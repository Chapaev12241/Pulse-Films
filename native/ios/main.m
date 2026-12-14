#import <QuartzCore/QuartzCore.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
static NSString *const PulseHome = @"https://pulse-films-arisha-ftrr-ekzj.onreza.app/";
@interface PulseController : UIViewController <WKNavigationDelegate, WKUIDelegate>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) UIView *cover;
@property(nonatomic) BOOL usingShell;
@property(nonatomic,strong) WKNavigation *pending;
@property(nonatomic,strong) UIButton *retry;
@property(nonatomic,strong) UILabel *mark;
@end
@implementation PulseController
- (void)viewDidLoad {
 [super viewDidLoad];self.view.backgroundColor=UIColor.blackColor;
 WKWebViewConfiguration *config=[WKWebViewConfiguration new];config.allowsInlineMediaPlayback=YES;config.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeNone;config.allowsPictureInPictureMediaPlayback=YES;
 NSString *css=[NSString stringWithContentsOfFile:[NSBundle.mainBundle pathForResource:@"iphone" ofType:@"css"] encoding:NSUTF8StringEncoding error:nil];
 if(css){
  NSData *json=[NSJSONSerialization dataWithJSONObject:@[css] options:0 error:nil];
  NSString *js=[NSString stringWithFormat:@"(()=>{if(location.origin!=='https://pulse-films-arisha-ftrr-ekzj.onreza.app')return;const s=document.createElement('style');s.textContent=%@[0];document.head.append(s)})()",[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding]];
  [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:js injectionTime:WKUserScriptInjectionTimeAtDocumentEnd forMainFrameOnly:YES]];
 }
 self.web=[[WKWebView alloc] initWithFrame:CGRectZero configuration:config];self.web.translatesAutoresizingMaskIntoConstraints=NO;self.web.navigationDelegate=self;self.web.UIDelegate=self;self.web.opaque=NO;self.web.backgroundColor=UIColor.blackColor;self.web.scrollView.backgroundColor=UIColor.blackColor;[self.view addSubview:self.web];
 [NSLayoutConstraint activateConstraints:@[[self.web.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],[self.web.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor],[self.web.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],[self.web.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor]]];
 self.web.scrollView.contentInsetAdjustmentBehavior=UIScrollViewContentInsetAdjustmentNever;
 self.cover=[[UIView alloc] initWithFrame:self.view.bounds];
 self.cover.autoresizingMask=UIViewAutoresizingFlexibleWidth|UIViewAutoresizingFlexibleHeight;
 self.cover.backgroundColor=[UIColor colorWithRed:.045 green:.046 blue:.06 alpha:1];
 [self.view addSubview:self.cover];
 self.mark=[UILabel new];self.mark.text=@"PULSE";self.mark.font=[UIFont systemFontOfSize:56 weight:UIFontWeightBlack];
 self.mark.textColor=[UIColor colorWithRed:1 green:.29 blue:.2 alpha:1];
 UILabel *subtitle=[UILabel new];subtitle.text=@"F  I  L  M  S";subtitle.font=[UIFont systemFontOfSize:14 weight:UIFontWeightSemibold];subtitle.textColor=UIColor.whiteColor;
 self.retry=[UIButton buttonWithType:UIButtonTypeSystem];[self.retry setTitle:@"Повторить подключение" forState:UIControlStateNormal];self.retry.tintColor=UIColor.whiteColor;
 [self.retry addTarget:self action:@selector(openHome) forControlEvents:UIControlEventTouchUpInside];
 UIStackView *stack=[[UIStackView alloc] initWithArrangedSubviews:@[self.mark,subtitle,self.retry]];
 stack.axis=UILayoutConstraintAxisVertical;stack.alignment=UIStackViewAlignmentCenter;stack.spacing=6;stack.translatesAutoresizingMaskIntoConstraints=NO;
 [self.cover addSubview:stack];[NSLayoutConstraint activateConstraints:@[[stack.centerXAnchor constraintEqualToAnchor:self.cover.centerXAnchor],[stack.centerYAnchor constraintEqualToAnchor:self.cover.centerYAnchor]]];
 [self openHome];
}
- (void)openHome {
 self.cover.hidden=NO;self.cover.alpha=1;self.retry.hidden=YES;
 if(!UIAccessibilityIsReduceMotionEnabled()){
  self.mark.transform=CGAffineTransformMakeScale(.82,.82);self.mark.alpha=.35;
  [UIView animateWithDuration:.7 delay:0 options:UIViewAnimationOptionAutoreverse|UIViewAnimationOptionRepeat|UIViewAnimationOptionAllowUserInteraction animations:^{self.mark.transform=CGAffineTransformIdentity;self.mark.alpha=1;} completion:nil];
 }
 self.usingShell=NO;
 self.pending=[self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:PulseHome] cachePolicy:NSURLRequestUseProtocolCachePolicy timeoutInterval:8]];
 [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(useShell) object:nil];
 [self performSelector:@selector(useShell) withObject:nil afterDelay:8];
}
- (void)useShell {
 if(self.usingShell||self.cover.hidden)return;
 self.usingShell=YES;
 [self.web stopLoading];
 NSString *html=[NSString stringWithContentsOfFile:[NSBundle.mainBundle pathForResource:@"shell" ofType:@"html"] encoding:NSUTF8StringEncoding error:nil];
 if(!html.length){[self failed];return;}
 self.pending=[self.web loadHTMLString:html baseURL:[NSURL URLWithString:PulseHome]];
}
- (void)failed {
 if(!self.usingShell){[self useShell];return;}
 [self.mark.layer removeAllAnimations];self.cover.hidden=NO;self.cover.alpha=1;self.retry.hidden=NO;
}
- (void)webView:(WKWebView *)web didFinishNavigation:(WKNavigation *)nav {
 if(nav!=self.pending||!self.retry.hidden)return;
 [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(useShell) object:nil];
 [UIView animateWithDuration:UIAccessibilityIsReduceMotionEnabled()?0:.32 animations:^{self.cover.alpha=0;} completion:^(BOOL done){if(done){self.cover.hidden=YES;[self.mark.layer removeAllAnimations];}}];
}
- (void)webView:(WKWebView *)web didFailNavigation:(WKNavigation *)nav withError:(NSError *)error {if(nav==self.pending&&error.code!=NSURLErrorCancelled)[self failed];}
- (void)webView:(WKWebView *)web didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {if(nav==self.pending&&error.code!=NSURLErrorCancelled)[self failed];}
- (void)webView:(WKWebView *)web decidePolicyForNavigationResponse:(WKNavigationResponse *)response decisionHandler:(void (^)(WKNavigationResponsePolicy))handler {
 if(response.isForMainFrame&&[response.response isKindOfClass:NSHTTPURLResponse.class]&&((NSHTTPURLResponse *)response.response).statusCode>=400){handler(WKNavigationResponsePolicyCancel);[self failed];return;}
 handler(WKNavigationResponsePolicyAllow);
}
- (UIStatusBarStyle)preferredStatusBarStyle{return UIStatusBarStyleLightContent;}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
 NSURL *url=action.request.URL;BOOL own=[url.host isEqualToString:[NSURL URLWithString:PulseHome].host];
 if(self.usingShell&&[url.absoluteString isEqualToString:@"about:blank"]){handler(WKNavigationActionPolicyAllow);return;}if(action.targetFrame.isMainFrame&&!own){handler(WKNavigationActionPolicyCancel);if([url.scheme isEqualToString:@"https"])[UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];return;}handler(WKNavigationActionPolicyAllow);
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
