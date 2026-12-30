//! No payloads, model names or conversation identifiers cross the status bridge.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum Phase {
    Setup,
    Offline,
    Failed,
    Waiting,
    Listening,
    Transcribing,
    Thinking,
    Searching,
    Working,
    Writing,
    Speaking,
    Success,
    Idle,
    Resting,
}

impl Phase {
    fn live(self) -> bool {
        matches!(
            self,
            Self::Waiting
                | Self::Listening
                | Self::Transcribing
                | Self::Thinking
                | Self::Searching
                | Self::Working
                | Self::Writing
                | Self::Speaking
        )
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Snapshot {
    version: u8,
    instance: u32,
    seq: u32,
    turn: u32,
    phase: Phase,
}

impl Snapshot {
    pub fn expiry_ms(self) -> Option<u64> {
        if self.phase.live() {
            Some(LEASE_MS)
        } else if self.phase == Phase::Success {
            Some(2600)
        } else {
            None
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Producer {
    last: Option<Snapshot>,
    started: u64,
    seen: u64,
}

const LEASE_MS: u64 = 16_000;

impl Producer {
    fn accept(&mut self, next: Snapshot, now: u64) -> bool {
        if next.version != 1 || next.seq == 0 || next.turn == 0 || next.instance == 0 {
            return false;
        }
        if let Some(old) = self.last {
            if old.instance != next.instance || old.seq >= next.seq || old.turn > next.turn {
                return false;
            }
            if old.turn == next.turn && !old.phase.live() {
                return false;
            }
        }
        if self.last.is_none_or(|old| old.turn != next.turn) {
            self.started = now;
        }
        self.last = Some(next);
        self.seen = now;
        true
    }

    fn phase(&self, now: u64) -> Phase {
        let Some(s) = self.last else {
            return Phase::Idle;
        };
        let age = now.saturating_sub(self.seen);
        if s.expiry_ms().is_some_and(|lease| age >= lease) {
            return Phase::Idle;
        }
        s.phase
    }
}

#[derive(Default)]
pub struct Coordinator {
    main: Producer,
    quick: Producer,
}

impl Coordinator {
    pub fn reset_main(&mut self) {
        self.main = Producer::default();
    }

    pub fn reset_quick(&mut self) {
        self.quick = Producer::default();
    }

    pub fn main(&mut self, mut snapshot: Snapshot, now: u64) -> bool {
        // A flare suppressed by a concurrent turn must never appear later.
        if snapshot.phase == Phase::Success && self.quick_active(now) {
            snapshot.phase = Phase::Idle;
        }
        self.main.accept(snapshot, now)
    }

    pub fn quick(&mut self, snapshot: Snapshot, now: u64) -> bool {
        use Phase::*;
        let accepted = matches!(
            snapshot.phase,
            Thinking | Searching | Working | Writing | Idle | Failed
        ) && self.quick.accept(snapshot, now);
        if accepted && snapshot.phase.live() && self.main.phase(now) == Success {
            if let Some(ref mut s) = self.main.last {
                s.phase = Idle;
            }
        }
        accepted
    }

    pub fn quick_active(&self, now: u64) -> bool {
        self.quick.phase(now).live()
    }

    pub fn current(&self, now: u64) -> Phase {
        use Phase::*;
        let main = self.main.phase(now);
        let quick = self.quick.phase(now);
        if matches!(main, Listening | Offline | Setup) {
            return main;
        }
        if quick.live() && (!main.live() || self.quick.started >= self.main.started) {
            return quick;
        }
        if !main.live() && quick == Failed && self.quick.started >= self.main.started {
            return Failed;
        }
        main
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Phase::*;

    fn msg(seq: u32, turn: u32, phase: Phase) -> Snapshot {
        Snapshot {
            version: 1,
            instance: 3,
            seq,
            turn,
            phase,
        }
    }

    #[test]
    fn strict_schema_and_channel() {
        assert!(serde_json::from_str::<Snapshot>(
            r#"{"version":1,"instance":3,"seq":1,"turn":1,"phase":"Thinking","text":"x"}"#
        )
        .is_err());
        let mut c = Coordinator::default();
        assert!(!c.quick(msg(1, 1, Listening), 0));
        assert!(!c.quick(msg(1, 1, Success), 0));
        assert!(!c.main(
            Snapshot {
                version: 2,
                ..msg(1, 1, Idle)
            },
            0
        ));
        assert!(c.main(msg(1, 1, Thinking), 1));
        assert!(!c.main(msg(1, 1, Writing), 2));
        assert!(c.main(msg(2, 1, Idle), 3));
        assert!(!c.main(msg(3, 1, Idle), 4));
        assert!(!c.main(msg(4, 1, Thinking), 4));
        let restart = Snapshot {
            instance: 4,
            ..msg(1, 1, Thinking)
        };
        assert!(!c.main(restart, 5));
        c.reset_main();
        assert!(c.main(restart, 6));
    }

    #[test]
    fn never_replays_a_suppressed_success_or_retains_a_lost_producer() {
        let mut c = Coordinator::default();
        c.main(msg(1, 1, Thinking), 0);
        c.quick(msg(1, 1, Writing), 1);
        c.main(msg(2, 1, Success), 2);
        c.quick(msg(2, 1, Idle), 3);
        assert_eq!(c.current(4), Idle);
        c.quick(msg(3, 2, Working), 5);
        c.reset_quick();
        assert_eq!(c.current(6), Idle);
        assert!(c.quick(
            Snapshot {
                instance: 7,
                ..msg(1, 1, Thinking)
            },
            7
        ));
    }

    #[test]
    fn heartbeat_does_not_steal_priority_or_fake_completion() {
        let mut c = Coordinator::default();
        c.main(msg(1, 1, Thinking), 1);
        c.quick(msg(1, 1, Writing), 2);
        c.main(msg(2, 1, Working), 3);
        assert_eq!(c.current(4), Writing);
        c.main(msg(3, 1, Success), 5);
        assert_eq!(c.current(6), Writing);
        c.main(msg(4, 2, Listening), 7);
        assert_eq!(c.current(8), Listening);
        c.main(msg(5, 2, Idle), 9);
        assert_eq!(c.current(10), Writing);
        assert_eq!(c.current(16_003), Idle);
        c.quick(msg(2, 1, Writing), 16_005);
        assert!(c.quick_active(16_006));
        c.quick(msg(3, 1, Idle), 16_007);
        assert_eq!(c.current(16_008), Idle);
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Frame {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Frame {
    pub fn clamp(self, x: f64, y: f64, w: f64, h: f64) -> (f64, f64) {
        (
            x.clamp(self.x, self.x + (self.w - w).max(0.0)),
            y.clamp(self.y, self.y + (self.h - h).max(0.0)),
        )
    }

    pub fn adjacent(self, orb: Frame) -> (f64, f64) {
        let left = orb.x - self.x;
        let right = self.x + self.w - orb.x - orb.w;
        let x = if left >= 572.0 || left >= right {
            orb.x - 572.0
        } else {
            orb.x + orb.w + 12.0
        };
        self.clamp(x, orb.y + (orb.h - 400.0) / 2.0, 560.0, 400.0)
    }
}

#[test]
fn places_quick_chat_inside_the_destination_display() {
    let screen = Frame {
        x: -1200.,
        y: 80.,
        w: 1200.,
        h: 800.,
    };
    let mut orb = Frame {
        x: -120.,
        y: 104.,
        w: 96.,
        h: 96.,
    };
    assert_eq!(screen.adjacent(orb), (-692., 80.));
    orb.x = -1190.;
    orb.y = 740.;
    assert_eq!(screen.adjacent(orb), (-1082., 480.));
}
