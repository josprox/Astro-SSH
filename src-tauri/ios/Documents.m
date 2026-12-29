#import <UIKit/UIKit.h>
#import <dispatch/dispatch.h>

// Receives only the app-generated release or loopback URL, never a user URL.
int astro_open_url(const char *address) {
    @autoreleasepool {
        if (NSThread.isMainThread) return 0;
        NSURL *url = [NSURL URLWithString:[NSString stringWithUTF8String:address]];
        if (!url) return 0;
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block BOOL opened = NO;
        dispatch_async(dispatch_get_main_queue(), ^{
            [UIApplication.sharedApplication openURL:url options:@{} completionHandler:^(BOOL success) {
                opened = success;
                dispatch_semaphore_signal(done);
            }];
        });
        return dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)) == 0 && opened;
    }
}

// Only the picker and presentation callbacks run on the main queue. The caller
// owns the private staging directory until the synchronous bridge returns.
typedef NS_ENUM(int, AstroOperation) { AstroFile, AstroFolder, AstroExport };
typedef NS_ENUM(int, AstroResult) {
    AstroCancelled, AstroOK, AstroUnavailable, AstroReadError, AstroTooLarge
};

@interface AstroPicker : NSObject <UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate>
@property(nonatomic, strong) dispatch_semaphore_t done;
@property(nonatomic, strong) NSURL *selection;
@property(nonatomic) AstroResult result;
@end

// UIKit holds its delegate weakly. Access this reference only on the main queue.
static AstroPicker *activePicker;

@implementation AstroPicker
- (void)finish:(AstroResult)result url:(NSURL *)url {
    if (activePicker != self) return;
    self.selection = url;
    self.result = result;
    activePicker = nil;
    dispatch_semaphore_signal(self.done);
}
- (void)documentPicker:(UIDocumentPickerViewController *)controller
    didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
    [self finish:urls.count == 1 ? AstroOK : AstroReadError url:urls.firstObject];
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
    [self finish:AstroCancelled url:nil];
}
- (void)presentationControllerDidDismiss:(UIPresentationController *)controller {
    [self finish:AstroCancelled url:nil];
}
@end

static UIViewController *presenter(void) {
    UIApplication *app = UIApplication.sharedApplication;
    if (@available(iOS 13.0, *)) {
        for (UIScene *scene in app.connectedScenes) {
            if (scene.activationState != UISceneActivationStateForegroundActive ||
                ![scene isKindOfClass:UIWindowScene.class]) continue;
            for (UIWindow *window in ((UIWindowScene *)scene).windows) {
                if (window.isKeyWindow) return window.rootViewController;
            }
        }
    }
    // Tauri applications using the original UIApplicationDelegate lifecycle.
    return app.keyWindow.rootViewController;
}

static AstroResult stage(NSURL *source, NSURL *directory, BOOL folder, uint64_t limit) {
    if (!source.isFileURL) return AstroReadError;
    BOOL scoped = [source startAccessingSecurityScopedResource];
    __block AstroResult result = AstroReadError;
    NSError *error = nil;
    NSFileCoordinator *coordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
    [coordinator coordinateReadingItemAtURL:source options:0 error:&error byAccessor:^(NSURL *url) {
        NSString *name = source.lastPathComponent;
        if (!name.length || [name containsString:@"/"] || [name containsString:@"\\"] ||
            [name isEqualToString:@"."] || [name isEqualToString:@".."]) return;
        NSFileManager *fm = NSFileManager.defaultManager;
        NSDictionary *attrs = [fm attributesOfItemAtPath:url.path error:nil];
        if (![attrs.fileType isEqualToString:(folder ? NSFileTypeDirectory : NSFileTypeRegular)]) return;
        if (!folder && attrs.fileSize > limit) {
            result = AstroTooLarge;
            return;
        }
        NSURL *target = [directory URLByAppendingPathComponent:name isDirectory:folder];
        if ([fm copyItemAtURL:url toURL:target error:nil]) result = AstroOK;
    }];
    if (scoped) [source stopAccessingSecurityScopedResource];
    return error ? AstroReadError : result;
}

int astro_document(int operation, const char *path, uint64_t limit) {
    @autoreleasepool {
        if (NSThread.isMainThread) return AstroUnavailable;
        NSURL *local = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        AstroPicker *request = [AstroPicker new];
        request.done = dispatch_semaphore_create(0);
        dispatch_async(dispatch_get_main_queue(), ^{
            UIViewController *host = presenter();
            if (activePicker || !host.view.window || host.presentedViewController ||
                host.isBeingDismissed || host.isBeingPresented) {
                request.result = AstroUnavailable;
                dispatch_semaphore_signal(request.done);
                return;
            }
            activePicker = request;
            // Use the UTI initializers for compatibility with iOS 13.
            UIDocumentPickerViewController *picker;
            if (operation == AstroExport) {
                picker = [[UIDocumentPickerViewController alloc] initWithURL:local
                    inMode:UIDocumentPickerModeExportToService];
            } else {
                NSString *type = operation == AstroFolder ? @"public.folder" : @"public.data";
                picker = [[UIDocumentPickerViewController alloc] initWithDocumentTypes:@[type]
                    inMode:UIDocumentPickerModeOpen];
            }
            if (!picker) {
                [request finish:AstroUnavailable url:nil];
                return;
            }
            picker.delegate = request;
            picker.allowsMultipleSelection = NO;
            picker.modalPresentationStyle = UIModalPresentationFullScreen;
            picker.presentationController.delegate = request;
            [host presentViewController:picker animated:YES completion:nil];
            if (!picker.presentingViewController) [request finish:AstroUnavailable url:nil];
        });
        dispatch_semaphore_wait(request.done, DISPATCH_TIME_FOREVER);
        if (request.result != AstroOK || operation == AstroExport) return request.result;
        return stage(request.selection, local, operation == AstroFolder, limit);
    }
}
