// The main WKWebView can be hidden when the nonactivating panel is clicked.
// Keep capture, silence detection and speech playback on the Mac main thread.
#import <AVFoundation/AVFoundation.h>

typedef void (*OrbiEvent)(uint32_t, const char *, const void *, size_t);
static AVAudioRecorder *recorder;
static NSTimer *meter;
static uint32_t recordingID;
static OrbiEvent recordingEvent;

static void finishRecording(const char *reason) {
    if (!recordingEvent) return;
    [meter invalidate];
    meter = nil;
    NSURL *url = recorder.url;
    [recorder stop];
    NSData *wav = !reason && url ? [NSData dataWithContentsOfURL:url] : nil;
    if (url) [[NSFileManager defaultManager] removeItemAtURL:url error:nil];
    recorder = nil;
    OrbiEvent callback = recordingEvent;
    recordingEvent = NULL;
    callback(recordingID, reason ?: "recorded", wav.bytes, wav.length);
}

void orbi_end_capture(uint32_t token, bool discard) {
    if (recordingEvent && (token == 0 || token == recordingID)) {
        finishRecording(discard || !recorder ? "cancelled" : NULL);
    }
}

static void beginCapture(void) {
    NSString *file = [NSUUID.UUID.UUIDString stringByAppendingPathExtension:@"wav"];
    NSURL *url = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:file]];
    NSDictionary *settings = @{
        AVFormatIDKey: @(kAudioFormatLinearPCM), AVSampleRateKey: @16000,
        AVNumberOfChannelsKey: @1, AVLinearPCMBitDepthKey: @16,
        AVLinearPCMIsFloatKey: @NO, AVLinearPCMIsBigEndianKey: @NO
    };
    recorder = [[AVAudioRecorder alloc] initWithURL:url settings:settings error:nil];
    recorder.meteringEnabled = YES;
    if (![recorder recordForDuration:61]) {
        finishRecording("Microphone unavailable. Check the input device in System Settings.");
        return;
    }
    recordingEvent(recordingID, "listening", NULL, 0);
    __block double lastSpeech = 0;
    __block int voiced = 0;
    meter = [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *unused __unused) {
        if (!recorder.recording) {
            finishRecording("Recording interrupted");
            return;
        }
        [recorder updateMeters];
        double elapsed = recorder.currentTime;
        if ([recorder averagePowerForChannel:0] > -43) {
            lastSpeech = elapsed;
            voiced++;
        }
        if (voiced < 2 && elapsed >= 10) {
            finishRecording("No speech detected. Click Orbi to try again.");
        } else if (elapsed >= 60 || (voiced >= 2 && elapsed - lastSpeech >= 1.3)) {
            finishRecording(NULL);
        }
    }];
}

void orbi_capture(uint32_t token, OrbiEvent callback) {
    finishRecording("cancelled");
    recordingID = token;
    recordingEvent = callback;
    AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
    if (status == AVAuthorizationStatusAuthorized) {
        beginCapture();
    } else if (status == AVAuthorizationStatusNotDetermined) {
        callback(token, "waiting", NULL, 0);
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (token != recordingID || !recordingEvent) return;
                if (granted) beginCapture();
                else finishRecording("Allow microphone access for OpenJarvis in System Settings.");
            });
        }];
    } else {
        finishRecording("Allow microphone access for OpenJarvis in System Settings.");
    }
}

@interface OrbiSpeaker : NSObject <AVSpeechSynthesizerDelegate>
@property(nonatomic, strong) AVSpeechSynthesizer *synth;
@property(nonatomic, strong) AVSpeechUtterance *utterance;
@property(nonatomic) uint32_t token;
@property(nonatomic) OrbiEvent callback;
@end

static OrbiSpeaker *speaker;

@implementation OrbiSpeaker
- (void)speechSynthesizer:(AVSpeechSynthesizer *)s didStartSpeechUtterance:(AVSpeechUtterance *)u {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (u == self.utterance) self.callback(self.token, "speaking", NULL, 0);
    });
}
- (void)finish:(AVSpeechUtterance *)u result:(const char *)result {
    if (!u || u != self.utterance) return;
    self.utterance = nil;
    self.callback(self.token, result, NULL, 0);
}
- (void)speechSynthesizer:(AVSpeechSynthesizer *)s didFinishSpeechUtterance:(AVSpeechUtterance *)u {
    dispatch_async(dispatch_get_main_queue(), ^{ [self finish:u result:"finished"]; });
}
- (void)speechSynthesizer:(AVSpeechSynthesizer *)s didCancelSpeechUtterance:(AVSpeechUtterance *)u {
    dispatch_async(dispatch_get_main_queue(), ^{ [self finish:u result:"cancelled"]; });
}
@end

void orbi_stop_speaking(uint32_t token) {
    if (token && token != speaker.token) return;
    [speaker finish:speaker.utterance result:"cancelled"];
    [speaker.synth stopSpeakingAtBoundary:AVSpeechBoundaryImmediate];
}

void orbi_speak(uint32_t token, const char *text, const char *identifier, float speed, OrbiEvent callback) {
    if (!speaker) {
        speaker = [OrbiSpeaker new];
        speaker.synth = [AVSpeechSynthesizer new];
        speaker.synth.delegate = speaker;
    }
    orbi_stop_speaking(0);
    AVSpeechUtterance *utterance = [AVSpeechUtterance speechUtteranceWithString:@(text)];
    if (identifier[0]) {
        AVSpeechSynthesisVoice *voice = [AVSpeechSynthesisVoice voiceWithIdentifier:@(identifier)];
        if (!voice) {
            callback(token, "Choose an installed voice in Settings.", NULL, 0);
            return;
        }
        utterance.voice = voice;
    }
    utterance.rate = AVSpeechUtteranceDefaultSpeechRate * speed;
    speaker.token = token;
    speaker.callback = callback;
    speaker.utterance = utterance;
    [speaker.synth speakUtterance:utterance];
}

char *orbi_voices_json(void) {
    NSMutableArray *items = [NSMutableArray array];
    for (AVSpeechSynthesisVoice *voice in AVSpeechSynthesisVoice.speechVoices) {
        [items addObject:@{@"id": voice.identifier, @"name": voice.name, @"language": voice.language}];
    }
    NSData *data = [NSJSONSerialization dataWithJSONObject:items options:0 error:nil];
    return strdup([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding].UTF8String);
}
void orbi_free_voices(char *json) { free(json); }
