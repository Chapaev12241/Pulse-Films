#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
static NSString *const PulseHome = @"https://pulse-films-mb-20261207.desyatnichenkoiosyf2.chatgpt.site/";
@interface PulseController : UIViewController <WKNavigationDelegate, WKUIDelegate>
@property(nonatomic,strong) WKWebView *web;
@end
@implementation PulseController
- (void)viewDidLoad {
 [super viewDidLoad];self.view.backgroundColor=UIColor.blackColor;
 WKWebViewConfiguration *config=[WKWebViewConfiguration new];config.allowsInlineMediaPlayback=YES;config.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeNone;config.allowsPictureInPictureMediaPlayback=YES;
 self.web=[[WKWebView alloc] initWithFrame:CGRectZero configuration:config];self.web.translatesAutoresizingMaskIntoConstraints=NO;self.web.navigationDelegate=self;self.web.UIDelegate=self;self.web.opaque=NO;self.web.backgroundColor=UIColor.blackColor;self.web.scrollView.backgroundColor=UIColor.blackColor;[self.view addSubview:self.web];
 [NSLayoutConstraint activateConstraints:@[[self.web.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],[self.web.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor],[self.web.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],[self.web.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor]]];
 [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:PulseHome]]];
}
- (UIStatusBarStyle)preferredStatusBarStyle{return UIStatusBarStyleLightContent;}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
 NSURL *url=action.request.URL;BOOL own=[url.host isEqualToString:[NSURL URLWithString:PulseHome].host];
 if(action.targetFrame.isMainFrame&&!own){handler(WKNavigationActionPolicyCancel);if([url.scheme isEqualToString:@"https"])[UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];return;}handler(WKNavigationActionPolicyAllow);
}
- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)features {if(!action.targetFrame&&[action.request.URL.scheme isEqualToString:@"https"])[UIApplication.sharedApplication openURL:action.request.URL options:@{} completionHandler:nil];return nil;}
- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completionHandler {UIAlertController *alert=[UIAlertController alertControllerWithTitle:@"Pulse Films" message:message preferredStyle:UIAlertControllerStyleAlert];[alert addAction:[UIAlertAction actionWithTitle:@"Отмена" style:UIAlertActionStyleCancel handler:^(UIAlertAction *a){completionHandler(NO);}]];[alert addAction:[UIAlertAction actionWithTitle:@"Продолжить" style:UIAlertActionStyleDefault handler:^(UIAlertAction *a){completionHandler(YES);}]];[self presentViewController:alert animated:YES completion:nil];}
@end
@interface PulseDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation PulseDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {self.window=[[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];self.window.rootViewController=[PulseController new];[self.window makeKeyAndVisible];return YES;}
@end
int main(int argc,char *argv[]){@autoreleasepool{return UIApplicationMain(argc,argv,nil,NSStringFromClass(PulseDelegate.class));}}
