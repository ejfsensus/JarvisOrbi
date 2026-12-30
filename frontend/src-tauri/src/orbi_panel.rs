//! Experimental AppKit host. All entry points and Objective-C callbacks run on
//! the main thread. The WKWebView has no script message handlers or Tauri IPC.
use crate::orbi::{Frame, Phase};
use objc::{
    class,
    declare::ClassDecl,
    msg_send,
    runtime::{Class, Object, Sel, BOOL, NO, YES},
    sel, sel_impl,
};
use std::{cell::Cell, path::Path, ptr::null_mut};

type Obj = *mut Object;
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Point {
    x: f64,
    y: f64,
}
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Size {
    w: f64,
    h: f64,
}
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Rect {
    p: Point,
    s: Size,
}

#[derive(Clone, Copy)]
pub enum Action {
    Open,
    Voice,
    CancelVoice,
    Pause,
    Hide,
    Settings,
}

#[derive(Clone, Copy)]
struct Panel {
    window: Obj,
    web: Obj,
    button: Obj,
    url: Obj,
    action: fn(Action),
    ready: bool,
    visible: bool,
    paused: bool,
    phase: Phase,
    screen: Frame,
    down: Option<(Point, Point)>,
    dragging: bool,
}
thread_local! { static PANEL: Cell<Option<Panel>> = const {Cell::new(None)}; }

unsafe fn text(value: &str) -> Obj {
    let string: Obj = msg_send![class!(NSString), alloc];
    let string: Obj =
        msg_send![string,initWithBytes:value.as_ptr() length:value.len() encoding:4usize];
    msg_send![string, autorelease]
}
unsafe fn mouse() -> Point {
    msg_send![class!(NSEvent), mouseLocation]
}
unsafe fn frame(view: Obj) -> Frame {
    let rect: Rect = msg_send![view, frame];
    Frame {
        x: rect.p.x,
        y: rect.p.y,
        w: rect.s.w,
        h: rect.s.h,
    }
}
unsafe fn visible(screen: Obj) -> Frame {
    let rect: Rect = msg_send![screen, visibleFrame];
    Frame {
        x: rect.p.x,
        y: rect.p.y,
        w: rect.s.w,
        h: rect.s.h,
    }
}
unsafe fn screen_id(screen: Obj) -> usize {
    let info: Obj = msg_send![screen, deviceDescription];
    let number: Obj = msg_send![info,objectForKey:text("NSScreenNumber")];
    msg_send![number, unsignedIntegerValue]
}
unsafe fn choose_screen(point: Option<Point>, id: usize) -> Obj {
    let screens: Obj = msg_send![class!(NSScreen), screens];
    let n: usize = msg_send![screens, count];
    for i in 0..n {
        let screen: Obj = msg_send![screens,objectAtIndex:i];
        let f = frame(screen);
        let matches = match point {
            Some(p) => p.x >= f.x && p.y >= f.y && p.x < f.x + f.w && p.y < f.y + f.h,
            None => screen_id(screen) == id,
        };
        if matches {
            return screen;
        }
    }
    msg_send![class!(NSScreen), mainScreen]
}
unsafe fn place(panel: &mut Panel, screen: Obj, pos: Point) {
    if screen.is_null() {
        return;
    }
    let bounds = visible(screen);
    let f = frame(panel.window);
    let (x, y) = bounds.clamp(pos.x, pos.y, f.w, f.h);
    panel.screen = bounds;
    let origin = Point { x, y };
    let _: () = msg_send![panel.window,setFrameOrigin:origin];
}
unsafe fn save(panel: Panel) {
    let defaults: Obj = msg_send![class!(NSUserDefaults), standardUserDefaults];
    let screen: Obj = msg_send![panel.window, screen];
    if screen.is_null() {
        return;
    }
    let f = frame(panel.window);
    let b = visible(screen);
    let x = (f.x - b.x) / (b.w - f.w).max(1.);
    let y = (f.y - b.y) / (b.h - f.h).max(1.);
    let _: () = msg_send![defaults,setInteger:screen_id(screen) forKey:text("OrbiDisplay")];
    let _: () = msg_send![defaults,setDouble:x forKey:text("OrbiX")];
    let _: () = msg_send![defaults,setDouble:y forKey:text("OrbiY")];
}
unsafe fn restore(panel: &mut Panel, reset: bool) {
    let defaults: Obj = msg_send![class!(NSUserDefaults), standardUserDefaults];
    let id: usize = if reset {
        0
    } else {
        msg_send![defaults,integerForKey:text("OrbiDisplay")]
    };
    let screen = choose_screen(None, id);
    if screen.is_null() {
        return;
    }
    let b = visible(screen);
    let size = frame(panel.window).w;
    let pos = if id != 0 {
        let x: f64 = msg_send![defaults,doubleForKey:text("OrbiX")];
        let y: f64 = msg_send![defaults,doubleForKey:text("OrbiY")];
        Point {
            x: b.x + x * (b.w - size),
            y: b.y + y * (b.h - size),
        }
    } else {
        Point {
            x: b.x + b.w - size - 24.,
            y: b.y + 24.,
        }
    };
    place(panel, screen, pos);
    if reset {
        save(*panel);
    }
}

pub fn adjacent() -> Option<(f64, f64)> {
    PANEL
        .get()
        .filter(|p| p.visible)
        .map(|p| unsafe { p.screen.adjacent(frame(p.window)) })
}

unsafe fn render(p: Panel) {
    if !p.ready {
        return;
    }
    let phase = serde_json::to_string(&p.phase).unwrap();
    let js = format!("window.updateOrbi({}, {})", phase, p.paused || !p.visible);
    let _: () =
        msg_send![p.web,evaluateJavaScript:text(&js) completionHandler:null_mut::<Object>()];
    let _: () = msg_send![p.button,setAccessibilityLabel:text(&format!("Orbi, {:?}. Toggle voice",p.phase))];
}
pub fn update(phase: Phase, paused: bool) {
    if let Some(mut p) = PANEL.get() {
        if p.phase == phase && p.paused == paused {
            return;
        }
        p.phase = phase;
        p.paused = paused;
        PANEL.set(Some(p));
        unsafe {
            render(p);
        }
    }
}
pub fn reset() {
    if let Some(mut p) = PANEL.get() {
        unsafe {
            restore(&mut p, true);
        }
        PANEL.set(Some(p));
    }
}
pub fn show(visible: bool) {
    if let Some(mut p) = PANEL.get() {
        p.visible = visible;
        p.down = None;
        PANEL.set(Some(p));
        unsafe {
            if visible {
                let _: () = msg_send![p.window, orderFrontRegardless];
                corners(&*p.button, sel!(mouseMoved:), null_mut());
            } else {
                let _: () = msg_send![p.window,orderOut:null_mut::<Object>()];
            }
            render(p);
        }
    }
}

extern "C" fn down(_: &Object, _: Sel, _: Obj) {
    if let Some(mut p) = PANEL.get() {
        unsafe {
            let f = frame(p.window);
            p.down = Some((mouse(), Point { x: f.x, y: f.y }));
            p.dragging = false;
            PANEL.set(Some(p));
        }
    }
}
extern "C" fn drag(_: &Object, _: Sel, _: Obj) {
    if let Some(mut p) = PANEL.get() {
        let Some((start, origin)) = p.down else {
            return;
        };
        unsafe {
            let now = mouse();
            let (dx, dy) = (now.x - start.x, now.y - start.y);
            if !p.dragging && dx.hypot(dy) <= 5. {
                return;
            }
            p.dragging = true;
            place(
                &mut p,
                choose_screen(Some(now), 0),
                Point {
                    x: origin.x + dx,
                    y: origin.y + dy,
                },
            );
            PANEL.set(Some(p));
        }
    }
}
extern "C" fn up(button: &Object, sel: Sel, event: Obj) {
    drag(button, sel, event);
    if let Some(mut p) = PANEL.get() {
        if p.down.take().is_none() {
            return;
        }
        PANEL.set(Some(p));
        if p.dragging {
            unsafe {
                save(p);
            }
        } else {
            (p.action)(Action::Voice);
        }
    }
}
extern "C" fn press(_: &Object, _: Sel) -> BOOL {
    if let Some(p) = PANEL.get() {
        (p.action)(Action::Voice);
    }
    YES
}
extern "C" fn accepts(_: &Object, _: Sel, _: Obj) -> BOOL {
    YES
}
extern "C" fn menu_action(_: &Object, _: Sel, item: Obj) {
    let tag: isize = unsafe { msg_send![item, tag] };
    if let Some(p) = PANEL.get() {
        (p.action)(match tag {
            0 => Action::Open,
            1 => Action::Voice,
            2 => Action::Pause,
            3 => Action::Hide,
            4 => Action::Settings,
            5 => Action::CancelVoice,
            _ => return,
        });
    }
}
extern "C" fn menu(_: &Object, _: Sel, event: Obj) {
    let Some(p) = PANEL.get() else { return };
    unsafe {
        let menu: Obj = msg_send![class!(NSMenu), new];
        let motion = if p.paused {
            "Resume motion"
        } else {
            "Pause motion"
        };
        for (i, label) in [
            "Open Jarvis",
            "Toggle voice",
            motion,
            "Hide orb",
            "Settings",
            "Cancel voice",
        ]
        .iter()
        .enumerate()
        {
            let item: Obj = msg_send![menu,addItemWithTitle:text(label) action:sel!(orbiAction:) keyEquivalent:text("")];
            let _: () = msg_send![item,setTarget:p.button];
            let _: () = msg_send![item,setTag:i as isize];
        }
        let _: () =
            msg_send![class!(NSMenu),popUpContextMenu:menu withEvent:event forView:p.button];
        let _: () = msg_send![menu, release];
    }
}

// Track locally, and only sample again while a transparent corner ignores events.
extern "C" fn corners(_: &Object, _: Sel, _: Obj) {
    let Some(p) = PANEL.get() else { return };
    if !p.visible || p.down.is_some() {
        return;
    }
    unsafe {
        let f = frame(p.window);
        let m = mouse();
        let (x, y) = (m.x - f.x, m.y - f.y);
        let r = f.w / 2.;
        let corner = x >= 0. && y >= 0. && x <= f.w && y <= f.h && (x - r).hypot(y - r) > r;
        let _: () = msg_send![p.window,setIgnoresMouseEvents:if corner {YES}else{NO}];
        if corner {
            let _: () = msg_send![class!(NSObject),cancelPreviousPerformRequestsWithTarget:p.button selector:sel!(mouseMoved:) object:null_mut::<Object>()];
            let _: () = msg_send![p.button,performSelector:sel!(mouseMoved:) withObject:null_mut::<Object>() afterDelay:0.04f64];
        }
    }
}
extern "C" fn changed(_: &Object, _: Sel, _: Obj) {
    if let Some(mut p) = PANEL.get() {
        unsafe {
            restore(&mut p, false);
            render(p);
        }
        PANEL.set(Some(p));
    }
}
extern "C" fn loaded(_: &Object, _: Sel, web: Obj, _: Obj) {
    if let Some(mut p) = PANEL.get().filter(|p| p.web == web) {
        p.ready = true;
        PANEL.set(Some(p));
        unsafe {
            render(p);
        }
    }
}
extern "C" fn policy(_: &Object, _: Sel, web: Obj, action: Obj, handler: Obj) {
    unsafe {
        let request: Obj = msg_send![action, request];
        let url: Obj = msg_send![request, URL];
        let allowed = PANEL.get().is_some_and(|p| {
            let same: BOOL = msg_send![url,isEqual:p.url];
            p.web == web && same == YES
        });
        let block = &*(handler as *const block2::Block<dyn Fn(isize)>);
        block.call((allowed as isize,));
    }
}

unsafe fn panel_class() -> &'static Class {
    if let Some(cls) = Class::get("OrbiPanel") {
        return cls;
    }
    extern "C" fn no(_: &Object, _: Sel) -> BOOL {
        NO
    }
    let mut decl = ClassDecl::new("OrbiPanel", class!(NSPanel)).unwrap();
    decl.add_method(
        sel!(canBecomeKeyWindow),
        no as extern "C" fn(&Object, Sel) -> BOOL,
    );
    decl.add_method(
        sel!(canBecomeMainWindow),
        no as extern "C" fn(&Object, Sel) -> BOOL,
    );
    decl.register()
}

unsafe fn button_class() -> &'static Class {
    if let Some(cls) = Class::get("OrbiButton") {
        return cls;
    }
    let mut decl = ClassDecl::new("OrbiButton", class!(NSButton)).unwrap();
    type Handler = extern "C" fn(&Object, Sel, Obj);
    decl.add_method(sel!(mouseDown:), down as Handler);
    decl.add_method(sel!(mouseDragged:), drag as Handler);
    decl.add_method(sel!(mouseUp:), up as Handler);
    decl.add_method(sel!(rightMouseDown:), menu as Handler);
    decl.add_method(sel!(orbiAction:), menu_action as Handler);
    decl.add_method(sel!(mouseMoved:), corners as Handler);
    decl.add_method(sel!(mouseEntered:), corners as Handler);
    decl.add_method(sel!(displayChanged:), changed as Handler);
    decl.add_method(
        sel!(acceptsFirstMouse:),
        accepts as extern "C" fn(&Object, Sel, Obj) -> BOOL,
    );
    decl.add_method(
        sel!(accessibilityPerformPress),
        press as extern "C" fn(&Object, Sel) -> BOOL,
    );
    decl.add_method(
        sel!(webView:didFinishNavigation:),
        loaded as extern "C" fn(&Object, Sel, Obj, Obj),
    );
    decl.add_method(
        sel!(webView:decidePolicyForNavigationAction:decisionHandler:),
        policy as extern "C" fn(&Object, Sel, Obj, Obj, Obj),
    );
    decl.register()
}

unsafe fn centers() -> [(Obj, Obj); 2] {
    let workspace: Obj = msg_send![class!(NSWorkspace), sharedWorkspace];
    [
        (
            msg_send![class!(NSNotificationCenter), defaultCenter],
            text("NSApplicationDidChangeScreenParametersNotification"),
        ),
        (
            msg_send![workspace, notificationCenter],
            text("NSWorkspaceDidWakeNotification"),
        ),
    ]
}

pub fn configure(dir: &Path, size: u16, spaces: bool, action: fn(Action)) {
    unsafe {
        let size = size.clamp(64, 160) as f64;
        let dimensions = Size { w: size, h: size };
        let rect = Rect {
            p: Point::default(),
            s: dimensions,
        };
        let nil = null_mut::<Object>();
        let mut p = if let Some(p) = PANEL.get() {
            p
        } else {
            let file = dir.join("index.html");
            if !file.is_file() {
                return;
            }
            let url: Obj = msg_send![class!(NSURL),fileURLWithPath:text(&file.to_string_lossy())];
            let _: Obj = msg_send![url, retain];
            let window: Obj = msg_send![panel_class(), alloc];
            let window: Obj = msg_send![window,initWithContentRect:rect styleMask:128usize backing:2usize defer:NO];
            let clear: Obj = msg_send![class!(NSColor), clearColor];
            let _: () = msg_send![window,setBackgroundColor:clear];
            let _: () = msg_send![window,setOpaque:NO];
            let _: () = msg_send![window,setHasShadow:NO];
            let _: () = msg_send![window,setHidesOnDeactivate:NO];
            let _: () = msg_send![window,setBecomesKeyOnlyIfNeeded:YES];
            let _: () = msg_send![window,setLevel:3isize];
            let _: () = msg_send![window,setAcceptsMouseMovedEvents:YES];
            let view: Obj = msg_send![window, contentView];
            let _: () = msg_send![view,setWantsLayer:YES];
            let config: Obj = msg_send![class!(WKWebViewConfiguration), new];
            let _: () = msg_send![config,setMediaTypesRequiringUserActionForPlayback:0usize];
            let web: Obj = msg_send![class!(WKWebView), alloc];
            let web: Obj = msg_send![web,initWithFrame:rect configuration:config];
            let _: () = msg_send![config, release];
            let button: Obj = msg_send![button_class(), alloc];
            let button: Obj = msg_send![button,initWithFrame:rect];
            let _: () = msg_send![button,setBordered:NO];
            let _: () = msg_send![button,setTransparent:YES];
            let _: () = msg_send![button,setTitle:text("")];
            let _: () = msg_send![web,setNavigationDelegate:button];
            let _: () = msg_send![view,addSubview:web];
            let _: () = msg_send![view,addSubview:button];
            let area: Obj = msg_send![class!(NSTrackingArea), alloc];
            // entered/exited | moved | activeAlways | inVisibleRect
            let area: Obj =
                msg_send![area,initWithRect:rect options:0x283usize owner:button userInfo:nil];
            let _: () = msg_send![button,addTrackingArea:area];
            let _: () = msg_send![area, release];
            for (center, name) in centers() {
                let _: () = msg_send![center,addObserver:button selector:sel!(displayChanged:) name:name object:nil];
            }
            let p = Panel {
                window,
                web,
                button,
                url,
                action,
                ready: false,
                visible: false,
                paused: true,
                phase: Phase::Idle,
                screen: Frame::default(),
                down: None,
                dragging: false,
            };
            PANEL.set(Some(p));
            let root: Obj = msg_send![class!(NSURL),fileURLWithPath:text(&dir.to_string_lossy()) isDirectory:YES];
            let _: Obj = msg_send![web,loadFileURL:url allowingReadAccessToURL:root];
            p
        };
        let behavior = if spaces { 1usize } else { 0usize };
        let _: () = msg_send![p.window,setCollectionBehavior:behavior];
        let _: () = msg_send![p.window,setContentSize:dimensions];
        let _: () = msg_send![p.web,setFrame:rect];
        let _: () = msg_send![p.button,setFrame:rect];
        let view: Obj = msg_send![p.window, contentView];
        let layer: Obj = msg_send![view, layer];
        let _: () = msg_send![layer,setCornerRadius:size/2.];
        let _: () = msg_send![layer,setMasksToBounds:YES];
        restore(&mut p, false);
        PANEL.set(Some(p));
    }
}

pub fn destroy() {
    let Some(p) = PANEL.take() else { return };
    unsafe {
        let _: () = msg_send![class!(NSObject),cancelPreviousPerformRequestsWithTarget:p.button];
        for (center, _) in centers() {
            let _: () = msg_send![center,removeObserver:p.button];
        }
        let _: () = msg_send![p.window,orderOut:null_mut::<Object>()];
        let _: () = msg_send![p.web,setNavigationDelegate:null_mut::<Object>()];
        let _: () = msg_send![p.web, stopLoading];
        for obj in [p.url, p.button, p.web, p.window] {
            let _: () = msg_send![obj, release];
        }
    }
}
