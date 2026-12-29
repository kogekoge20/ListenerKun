using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Web.WebView2.Wpf;
using ListenerDesktop;

static class ListenerControlChecks
{
 static int checks;
 static void Check(bool value,string label){if(!value)throw new Exception(label);checks++;Console.WriteLine("PASS "+label);}
 static IEnumerable<T> Find<T>(DependencyObject root) where T:DependencyObject{if(root is T value)yield return value;for(int i=0;i<VisualTreeHelper.GetChildrenCount(root);i++)foreach(var node in Find<T>(VisualTreeHelper.GetChild(root,i)))yield return node;}
 static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
 static bool Until(Func<bool> test,int milliseconds=15000){var clock=Stopwatch.StartNew();while(clock.ElapsedMilliseconds<milliseconds){Pump();if(test())return true;Thread.Sleep(10);}return false;}
 static void CheckTaskbar()
 {
  var b = new System.Drawing.Rectangle(-1920,0,1920,1080);
  var expected = new System.Drawing.Rectangle[] {
   new(-1916,0,1916,1080), new(-1920,4,1920,1076),
   new(-1920,0,1916,1080), new(-1920,0,1920,1076)
  };
  for(int i=0;i<4;i++){
   var safe=TaskbarLayout.Inset(b,b,1<<i);
   Check(TaskbarLayout.Fit(b,safe)==expected[i],"auto-hide edge "+i);
   Check(TaskbarLayout.Fit(expected[i],safe)==expected[i],"no double inset "+i);
   var docked=TaskbarLayout.Inset(b,expected[i],0);
   Check(docked==expected[i],"docked edge "+i);
  }
  var area=TaskbarLayout.Inset(b,b,15);
  Check(area==new System.Drawing.Rectangle(-1916,4,1912,1072),"unknown edge fallback");
  var small=new System.Drawing.Rectangle(-900,400,300,100);
  Check(TaskbarLayout.Fit(small,area)==small,"interior placement unchanged");
  var right=new System.Drawing.Rectangle(0,0,1920,1080);
  Check(TaskbarLayout.OuterArea(new[]{(b,expected[3]),(right,right)})==
   new System.Drawing.Rectangle(-1920,0,3840,1076),"spanning displays with one bottom bar");
  var work=new System.Drawing.Rectangle(0,0,1920,1000);
  Check(TaskbarLayout.Fit(new(0,1000,800,80),work)==new System.Drawing.Rectangle(0,920,800,80),
   "narrow overlay moves out of docked taskbar");
  foreach(var screen in System.Windows.Forms.Screen.AllScreens)
   Console.WriteLine($"{screen.DeviceName} {screen.Bounds} => {TaskbarLayout.SafeArea(screen)}");
 }
 [STAThread] static int Main(string[] args)
 {
  CheckTaskbar();
  if(args.Contains("--taskbar-only"))return 0;
  SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
  var root=Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,"../../../../../"));var output=Path.Combine(root,"data/listener-unified-checks");Directory.CreateDirectory(output);
  try
  {
   var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
   var longest="https://"+new string('a',63)+"."+new string('b',63)+".chatgpt.site/";
   Check(ParticipationControl.ShareUrl(ConnectionMode.Fixed,longest)==longest,"Long valid fixed hostname is accepted");
   Check(ParticipationControl.ShareUrl(ConnectionMode.Quick,"https://"+new string('a',64)+".trycloudflare.com/")==null,
     "Malformed public hostnames cannot reach the QR encoder");
   foreach(int length in new[]{36,62,63,78,111,longest.Length,152}){
     var input=length==longest.Length?longest:"https://"+new string('x',length-8);
     Check(ReadQr.Decode(ListenerShareWindow.RenderCode(input))==input,"QR pixels decode with valid format and parity at "+length+" bytes");
   }
   var utf8Start=ParticipationControl.CreateServiceStartInfo(root);utf8Start.ArgumentList.Clear();utf8Start.ArgumentList.Add("-e");utf8Start.ArgumentList.Add("process.stdout.write(JSON.stringify({type:'status',message:'リスナー君の固定URL：準備できました。'}));process.stderr.write('接続を準備中です');");
   using(var utf8Process=Process.Start(utf8Start)!){var stdout=utf8Process.StandardOutput.ReadToEnd();var stderr=utf8Process.StandardError.ReadToEnd();Check(utf8Process.WaitForExit(5000)&&stdout.Contains("リスナー君の固定URL：準備できました。")&&stderr=="接続を準備中です","Real Node UTF-8 status and error output preserve Japanese characters");}
   var setupRoot=Path.Combine(output,"setup-"+Guid.NewGuid().ToString("N"));
   var folder=Path.Combine(setupRoot,"listener-desktop-overlay");
   var config=Path.Combine(setupRoot,"listener-gateway","fixed-public.json");
   var controller=new Controller(folder,false);
   var content=(FrameworkElement)controller.Content;content.Measure(new Size(880,800));content.Arrange(new Rect(0,0,880,800));content.UpdateLayout();
   var tabs=Find<TabControl>(content).Single();Check(tabs.Items.Count==4&&tabs.SelectedIndex==0&&((TabItem)tabs.Items[3]).Header.ToString()=="接続設定","Start on participation with a separate connection tab");
   var setup=Find<SetupPage>(content).Single();
   bool Includes(string term)=>Find<TextBlock>(content).Any(t=>t.Text.Contains(term));
   tabs.SelectedIndex=1;content.UpdateLayout();
   Check(Includes("動物デザイン　イラスト調"),"Offline defaults show the illustrated animal design");
   var settings=Find<ParticipationControl>(content).Single();
   var details=Find<Expander>(settings).Single();
   var panes=settings.Children.OfType<ScrollViewer>().ToArray();
   void ArrangeDisplay(double width,double height){
    var size=new Size(width-18,height-42);
    content.Measure(size);content.Arrange(new Rect(size));content.UpdateLayout();Pump();
    Console.WriteLine($"Display {width}x{height} "+string.Join(", ",panes.Select(p=>$"{p.ExtentHeight:F0}/{p.ViewportHeight:F0}")));
   }
   Check(controller.Width==Math.Min(1040,SystemParameters.WorkArea.Width)&&controller.Height==Math.Min(980,SystemParameters.WorkArea.Height),
     "Controller starts within the desktop work area");
   details.IsExpanded=true;
   ArrangeDisplay(1040,980);
   Check(panes.Length==2&&panes.All(p=>p.ComputedVerticalScrollBarVisibility!=Visibility.Visible&&p.ScrollableHeight==0),
     "Both display panes fit at default size with placement details expanded");
   var layout=new RenderTargetBitmap((int)content.ActualWidth,(int)content.ActualHeight,96,96,PixelFormats.Pbgra32);
   layout.Render(content);var layoutEncoder=new PngBitmapEncoder();layoutEncoder.Frames.Add(BitmapFrame.Create(layout));
   using(var file=File.Create(Path.Combine(output,"display-layout.png")))layoutEncoder.Save(file);
   ArrangeDisplay(800,620);
   Check(panes.All(p=>p.ComputedVerticalScrollBarVisibility==Visibility.Visible&&p.ViewportHeight>0),
     "A smaller window keeps both display panes scrollable");
   foreach(var pane in panes)pane.ScrollToBottom();
   content.UpdateLayout();Pump();
   details.IsExpanded=false;
   ArrangeDisplay(1040,980);
   Check(panes.All(p=>p.VerticalOffset==0&&p.ScrollableHeight==0),"Restoring the window clears unnecessary scrolling");
   ArrangeDisplay(898,842);
   tabs.SelectedIndex=2;content.UpdateLayout();
   Check(Includes("顔なし")&&Includes("標準 4 種")&&!Directory.Exists(Path.GetDirectoryName(config)),"Defaults visible without creating gateway data");
   Check(Includes("承認待ち")&&Includes("非公開のスタンプ")&&Includes("申請の確認と承認は「まとめて準備」"),"Unavailable stamp actions retain headings and preparation hints");
   var stampsFolder=Path.Combine(setupRoot,"listener-gateway","stamps");
   Directory.CreateDirectory(stampsFolder);
   var sceneFile=Path.Combine(setupRoot,"listener-gateway","scene.json");
   File.WriteAllText(sceneFile,System.Text.Json.JsonSerializer.Serialize(new{version=1,scene=new{width=1000,height=240,size=64,animalStyle="classic"}}));
   var catalog=Path.Combine(stampsFolder,"catalog.json");
   File.WriteAllText(catalog,"{broken");
   tabs.SelectedIndex=1;content.UpdateLayout();
   Check(Includes("読み取れません")&&File.ReadAllText(catalog)=="{broken","Invalid catalog is left intact");
   Check(Includes("動物デザイン　プロトタイプ"),"A saved classic selection is labeled as prototype");
   File.WriteAllText(sceneFile,System.Text.Json.JsonSerializer.Serialize(new{version=1,scene=new{width=1000,height=240,size=64}}));
   var sample=System.Text.Json.JsonSerializer.Serialize(new{version=1,settings=new{faceless=false,volume=73},records=new[]{new{status="approved",name="承認サンプル"},new{status="pending",name="未承認サンプル"}}});
   File.WriteAllText(catalog,sample);
   tabs.SelectedIndex=2;content.UpdateLayout();
   Check(Includes("顔付き")&&Includes("73%")&&Includes("承認サンプル")&&!Includes("未承認サンプル")&&File.ReadAllText(catalog)==sample,"Offline tab shows saved face and approved stamps only");
   tabs.SelectedIndex=1;content.UpdateLayout();
   Check(Includes("顔付き")&&Includes("固定URLへの接続や参加ONは不要"),"Display tab explains what preparation unlocks");
   Check(Includes("動物デザイン　イラスト調"),"A saved scene without a style uses the new default");
   Check(Includes("キャラクターの表示設定・OBSプレビュー")&&Includes("スタンプの表示・音・受付設定")&&Includes("OBS負荷試験"),"Display section names are visible before preparation");
   tabs.SelectedIndex=0;content.UpdateLayout();
   Directory.CreateDirectory(folder);
   File.WriteAllText(Path.Combine(folder,"setup-seen"),"1");
   Check(!LocalGuide.Suppressed(folder),"Old setup marker is not an opt-out");
   var owner=new Window{Width=650,Height=540,Left=20,Top=30,WindowStartupLocation=WindowStartupLocation.Manual,ShowInTaskbar=false};
   owner.Show();
   void VisitGuide(bool skip)
   {
    var guide=new LocalGuide(folder,()=>tabs.SelectedIndex=3){Owner=owner,ShowActivated=false};
    bool rendered=false;
    guide.ContentRendered+=(_,_)=>rendered=true;
    guide.Show();Until(()=>rendered);Pump();
    Check(guide.IsVisible&&owner.IsEnabled,"Guide stays visible with the host enabled");
    if(Native.GetWindowRect(new System.Windows.Interop.WindowInteropHelper(owner).Handle,out var hostRect)
        &&Native.GetWindowRect(new System.Windows.Interop.WindowInteropHelper(guide).Handle,out var guideRect)
        &&System.Windows.Forms.Screen.PrimaryScreen!.WorkingArea.Right-hostRect.Right>=guideRect.Right-guideRect.Left+8)
        Check(guideRect.Left>=hostRect.Right,$"Guide placed beside the host ({guideRect.Left} >= {hostRect.Right})");
     var box=Find<CheckBox>(guide).Single();
     Check(box.IsChecked==LocalGuide.Suppressed(folder),"Guide reflects the saved preference");
     var picture=new RenderTargetBitmap((int)guide.ActualWidth,(int)guide.ActualHeight,96,96,PixelFormats.Pbgra32);
     picture.Render(guide);
     var png=new PngBitmapEncoder();png.Frames.Add(BitmapFrame.Create(picture));
     if(skip)using(var stream=File.Create(Path.Combine(output,"local-guide.png")))png.Save(stream);
     box.IsChecked=skip;
     void Navigate(string label){
      Find<Button>(guide).Single(b=>b.Content?.ToString()==label).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
      Pump();
     }
     Check(guide.Title=="ローカル動作確認","The guide opens on local checks");
     Navigate("公開URLの接続ガイドへ進む");
     Check(guide.Title=="公開URLの接続ガイド"&&tabs.SelectedIndex==3&&!File.Exists(config),"The public guide opens connection settings without registration");
     Navigate("ローカル動作確認に戻る");
     Check(guide.Title=="ローカル動作確認"&&box.IsChecked==skip,"Returning to local checks preserves the checkbox");
     tabs.SelectedIndex=0;
     guide.Close();
    Check(LocalGuide.Suppressed(folder)==skip,"Guide dismissal saves only explicit opt-out");
   }
   VisitGuide(false);VisitGuide(true);VisitGuide(false);
   owner.Close();
   Check(Find<Button>(content).Any(b=>b.Content?.ToString()=="使い方")&&!File.Exists(config),"Guide can be reopened and does not create a registration");
   tabs.SelectedIndex=3;content.UpdateLayout();
   void SelectMode(string label){
     var button=Find<RadioButton>(setup).Single(b=>Equals(b.Content,label));
     button.IsChecked=true;button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));content.UpdateLayout();
   }
   var pref=Path.Combine(folder,"connection-mode.txt");
   Check(setup.Mode==ConnectionMode.Local&&!File.Exists(pref),"First launch is local and does not create a mode file");
   SelectMode("かんたん接続（一時URL）");
   Check(ConnectionPreference.Read(folder)==ConnectionMode.Quick&&!File.Exists(config)&&Includes("cloudflared.exe が見つかりません"),"Quick mode is persisted without fixed registration");
   Check(Find<Button>(setup).Any(b=>Equals(b.Content,"配置先フォルダーを開く"))&&Includes("一時URLで招待する"),"Quick setup links and instructions");
   tabs.SelectedIndex=0;content.UpdateLayout();
   Check(!Find<Button>(content).Single(b=>Equals(b.Content,"リスナーURLをコピー")).IsEnabled,"Quick copy disabled before live connection");
   Find<Button>(content).Single(b=>Equals(b.Content,"まとめて準備")).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
   Check(Includes("接続ツールが見つかりません")&&Find<ParticipationControl>(content).Single().CanConfigure,"Missing cloudflared stays idle and suggests setup");
   Find<Button>(content).Single(b=>Equals(b.Content,"接続設定")).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
   content.UpdateLayout();
   Check(tabs.SelectedIndex==3,"Connection shortcut opens the correct tab");
   Check(ParticipationControl.ShareUrl(ConnectionMode.Quick,"https://example.trycloudflare.com")=="https://example.trycloudflare.com/" &&
     ParticipationControl.ShareUrl(ConnectionMode.Quick,"https://example.test.chatgpt.site")==null &&
     ParticipationControl.ShareUrl(ConnectionMode.Quick,"http://127.0.0.1:17871")==null &&
     ParticipationControl.ShareUrl(ConnectionMode.Quick,"https://example.trycloudflare.com/a")==null &&
     ParticipationControl.ShareUrl(ConnectionMode.Fixed,"https://example.trycloudflare.com")==null &&
     ParticipationControl.ShareUrl(ConnectionMode.Fixed,"https://example.test.chatgpt.site")=="https://example.test.chatgpt.site/",
     "Only matching HTTPS participant root URLs can be shared");
   var snap=new RenderTargetBitmap(880,800,96,96,PixelFormats.Pbgra32);snap.Render(content);
   var shot=new PngBitmapEncoder();shot.Frames.Add(BitmapFrame.Create(snap));using(var file=File.Create(Path.Combine(output,"setup.png")))shot.Save(file);
   void Press(string label)=>Find<Button>(setup).Single(b=>b.Content?.ToString()==label).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
   SelectMode("固定URL（ChatGPT Sites）");
   Find<Expander>(setup).Single().IsExpanded=true;content.UpdateLayout();
   var url=Find<TextBox>(setup).Single();var secret=Find<PasswordBox>(setup).Single();
   var pending=Path.Combine(setupRoot,"listener-gateway","pending-site.key");
   Press("新しい参加ページを準備する");content.UpdateLayout();
   var generated=File.ReadAllText(pending);
   var prompt=SetupPage.RequestText(generated);
   Check(generated.Length==64&&!prompt.Contains(generated)&&prompt.Contains("LISTENER_KEY_SHA256=")&&!File.Exists(config),"Preparing a new page exposes only the verifier and does not register a URL");
   tabs.SelectedIndex=0;tabs.SelectedIndex=3;content.UpdateLayout();
   Press("新しい参加ページの準備を再開する");
   Check(File.ReadAllText(pending)==generated&&secret.Visibility==Visibility.Collapsed,"Resume reuses the same key without displaying it");
   url.Text="https://example.invalid";Press("接続設定を保存");
   Check(!File.Exists(config)&&File.Exists(pending),"Invalid draft URL preserves pending setup");
   Check(Includes("対応する参加ページのURLではありません"),"Unsupported HTTPS host is distinguished from a missing scheme");
   url.Text="https://new.fixture.chatgpt.site/";Press("接続設定を保存");
   Check(File.ReadAllText(config).Contains(generated)&&!File.Exists(pending),"New page saves the original key and retires the draft");
   File.Delete(config);setup.RefreshStatus();Find<Expander>(setup).Single().IsExpanded=true;content.UpdateLayout();
   url.Text="https://invalid.example";secret.Password=new string('a',64);Press("接続設定を保存");
   Check(!File.Exists(config),"Only supported Sites addresses are accepted");
   url.Text="https://sample.fixture.chatgpt.site/";secret.Password="bad";Press("接続設定を保存");
   Check(!File.Exists(config),"Malformed keys are rejected");
   secret.Password=new string('a',64);Press("接続設定を保存");
   var saved=File.ReadAllText(config);
   Check(saved.Contains("sample.fixture.chatgpt.site\"")&&secret.Password.Length==0,"Saving normalizes the URL and clears the key");
   secret.Password=new string('b',64);Press("接続設定を保存");
   Check(File.ReadAllText(config)==saved,"No implicit replacement of an existing registration");
   SelectMode("かんたん接続（一時URL）");
   Check(File.ReadAllText(config)==saved&&ConnectionPreference.Read(folder)==ConnectionMode.Quick&&secret.Password.Length==0,"Changing to quick preserves credentials and clears unsaved secret");
   SelectMode("ローカル動作確認");
   Check(ConnectionPreference.Read(folder)==ConnectionMode.Local&&File.ReadAllText(config)==saved,"Local overrides a saved fixed site");
   File.WriteAllText(pref,"unknown");
   Check(ConnectionPreference.Read(folder)==ConnectionMode.Local,"Unknown preference fails closed");
   File.Delete(pref);
   Check(ConnectionPreference.Read(folder)==ConnectionMode.Fixed,"Existing fixed sites retain their original mode on upgrade");
   SelectMode("固定URL（ChatGPT Sites）");
   secret.Password=new string('c',64);
   tabs.SelectedIndex=0;content.UpdateLayout();Pump();
   Check(secret.Password.Length==0,"Leaving setup clears any unsaved key");
   Check(tabs.Items.Cast<TabItem>().All(t=>t.Content==null)&&Find<ParticipationControl>(content).Count()==1,"The shared WebView host is independent of tab focus");
   var labels=Find<Button>(content).Select(b=>b.Content?.ToString()).ToArray();Check(!labels.Contains("まとめて停止")&&new[]{"まとめて準備","管理URLをコピー","リスナーURLをコピー","受付パネルを開く","見た目のプレビュー"}.All(labels.Contains),"A single preparation toggle and both URL copy actions are available");
   tabs.SelectedIndex=1;content.UpdateLayout();Pump();
   Check(Find<Button>(content).Any(b=>b.IsVisible&&b.Content?.ToString()=="表示テスト開始"||b.Content?.ToString()=="選択画面全体に表示"&&b.Visibility==Visibility.Visible),"Display controls are mounted on the settings tab");
   tabs.SelectedIndex=2;content.UpdateLayout();Pump();tabs.SelectedIndex=0;content.UpdateLayout();
   var image=new RenderTargetBitmap(880,800,96,96,PixelFormats.Pbgra32);image.Render(content);var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(image));using(var file=File.Create(Path.Combine(output,"control-layout.png")))encoder.Save(file);
   controller.Close();var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);
   Check(!File.Exists(Path.Combine(folder,"settings.json")),"Unprepared controller leaves overlay placement untouched");
   const string quickUrl="https://smartphone-preview.trycloudflare.com/";
   var listener=new TcpListener(IPAddress.Loopback,0);listener.Start();var fixtureUrl=$"http://127.0.0.1:{((IPEndPoint)listener.LocalEndpoint).Port}/";
   var serving=Task.Run(async()=>{try{while(true){var client=await listener.AcceptTcpClientAsync();_ = Task.Run(async()=>{using(client){var stream=client.GetStream();using var reader=new StreamReader(stream,Encoding.ASCII,false,1024,true);var first=await reader.ReadLineAsync();while(!string.IsNullOrEmpty(await reader.ReadLineAsync())){}var text=first?.Contains("api/state")==true?System.Text.Json.JsonSerializer.Serialize(new{enabled=false,publicUrl=quickUrl}):"<!doctype html><title>Isolated manager fixture</title><h1>参加管理画面の表示テスト</h1><button>参加受付は変更しません</button><script>window.chrome.webview.postMessage(JSON.stringify({count:'1 / 20',rows:['リスナー 1'],url:''}))</script>";var body=Encoding.UTF8.GetBytes(text);await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n"));await stream.WriteAsync(body);}});}}catch{}});
   var fixtureRoot=Path.Combine(setupRoot,"service");
   var serviceDir=Directory.CreateDirectory(Path.Combine(fixtureRoot,"prototypes","listener-gateway"));
   File.WriteAllText(Path.Combine(serviceDir.FullName,"unified-service.cjs"),
    "require('node:readline').createInterface({input:process.stdin}).on('line',s=>{const {op,mode}=JSON.parse(s);if(op==='prepare')setTimeout(()=>console.log(JSON.stringify({type:'ready',publicReady:mode==='quick',message:'ready'})),120);else setTimeout(()=>process.exit(op==='stop_all'?0:1),120)})");
   var fakeTools=Directory.CreateDirectory(Path.Combine(fixtureRoot,"data/listener-gateway/tools"));
   File.WriteAllText(Path.Combine(fakeTools.FullName,"cloudflared.exe"),"test marker only");
   int localShows=0;var copies=new List<string>();bool clipboardBusy=false,readBusy=false;
   string clipboardText="";int reads=0;
   var controlView=new ParticipationControl(fixtureRoot,Path.Combine(output,"isolated-webview"),()=>{localShows++;return Task.CompletedTask;},()=>{},fixtureUrl,
     text=>{if(clipboardBusy)throw new System.Runtime.InteropServices.COMException();copies.Add(text);clipboardText=text;},
     ()=>{reads++;if(readBusy)throw new System.Runtime.InteropServices.COMException();return clipboardText;});
   var testWindow=new Window{Content=controlView,Width=860,Height=700,Left=-10000,Top=-10000,ShowActivated=false,ShowInTaskbar=false};
   try
   {
    testWindow.Show();var view=Find<WebView2CompositionControl>(controlView).Single();
    Check(Until(()=>view.CoreWebView2!=null),"Embedded management WebView initializes without a public connection");
    string title="";Check(Until(()=>{var result=view.CoreWebView2.ExecuteScriptAsync("document.title");if(!Until(()=>result.IsCompleted,2000))return false;title=result.Result;return title.Contains("Isolated manager fixture");}),"Embedded view loads a loopback management page inside the control window");
    Check(Until(()=>Find<TextBlock>(controlView).Any(t=>t.Text=="リスナー 1")),"Participant list reaches the fixed native header");
    controlView.HandleLine("{\"type\":\"server-ready\",\"message\":\"手元表示は利用できます。公開接続を準備中です。\"}");
    Check(Until(()=>localShows==1),"Local display is prepared on server-ready without waiting for public ready");
    controlView.HandleLine("{\"type\":\"server-ready\",\"message\":\"固定URLへの接続を準備中です\"}");Pump();
    Check(localShows==1&&Find<TextBlock>(controlView).Any(t=>t.Text=="固定URLへの接続を準備中です"),"Repeated server readiness preserves Japanese progress and does not open duplicate displays");
    var toggle=Find<Button>(controlView).Single(b=>Equals(b.Content,"まとめて準備"));
    controlView.SelectMode(ConnectionMode.Quick);
    var share=Find<Button>(controlView).Single(b=>Equals(b.Content,"リスナーURLをコピー"));
    void ClickToggle()=>toggle.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
    ClickToggle();ClickToggle();
    Check(!toggle.IsEnabled&&Equals(toggle.Content,"準備中…")&&!controlView.CanConfigure,"Preparation prevents duplicate requests and configuration changes");
    Check(Until(()=>toggle.IsEnabled&&Equals(toggle.Content,"まとめて停止"))&&!controlView.CanConfigure,"The same button switches to stop after readiness");
    Check(share.IsEnabled,"App sends explicit quick mode and enables copy on confirmation");
    ListenerShareWindow? Invite()=>testWindow.OwnedWindows.OfType<ListenerShareWindow>().SingleOrDefault();
    void Click(Button button)=>button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
    Click(share);
    Check(Until(()=>Invite()?.IsVisible==true)&&copies.Single()==quickUrl,"Quick copy opens a nonmodal confirmation for the public link");
    var invitation=Invite()!;
    var panel=(FrameworkElement)invitation.Content;panel.UpdateLayout();
    var displayed=Find<TextBox>(panel).Single();
    Check(displayed.IsReadOnly&&displayed.Text==quickUrl&&testWindow.IsEnabled,"Displayed link is selectable while controller remains interactive");
    var code=Find<Image>(panel).Single();
    var picture=new RenderTargetBitmap((int)panel.ActualWidth,(int)panel.ActualHeight,96,96,PixelFormats.Pbgra32);
    picture.Render(panel);var encoderQr=new PngBitmapEncoder();encoderQr.Frames.Add(BitmapFrame.Create(picture));
    using(var file=File.Create(Path.Combine(output,"listener-qr.png")))encoderQr.Save(file);
    var corner=code.TranslatePoint(new Point(),panel);
    var qr=new CroppedBitmap(picture,new Int32Rect((int)Math.Round(corner.X),(int)Math.Round(corner.Y),
        (int)Math.Round(code.ActualWidth),(int)Math.Round(code.ActualHeight)));
    Check(ReadQr.Decode(qr)==copies.Single(),"Rendered QR pixels and clipboard contain identical participant URLs");
    var again=Find<Button>(panel).Single(b=>Equals(b.Content,"もう一度コピー"));
    Click(again);
    Check(Until(()=>copies.Count==2)&&Invite()==invitation&&copies.Last()==quickUrl,"Repeat copy rechecks the address and reuses the same window");
    Check(reads==0,"Successful writes never read the clipboard");
    clipboardBusy=true;Click(again);
    Check(Until(()=>reads==1)&&Find<TextBlock>(panel).Any(t=>t.Text=="リスナーURLをコピーしました。")&&
      Find<TextBlock>(controlView).Any(t=>t.Text=="URLをコピーしました。"),"A matching URL after a write error is reported as copied");
    clipboardText=quickUrl+"other";Click(again);
    Check(Until(()=>Find<TextBlock>(panel).Any(t=>t.Text.Contains("手動でコピー")))&&Invite()==invitation,"Clipboard failure leaves QR and selectable link available");
    readBusy=true;Click(again);
    Check(Until(()=>reads==3)&&Find<TextBlock>(panel).Any(t=>t.Text.Contains("確認できません")),"Unreadable clipboard keeps the manual copy fallback");
    clipboardBusy=readBusy=false;Click(again);
    Check(Until(()=>Find<TextBlock>(panel).Any(t=>t.Text=="リスナーURLをコピーしました。")),"A successful retry clears the fallback message");
    controlView.HandleLine("{\"type\":\"disconnected\",\"publicReady\":false,\"message\":\"公開接続が終了しました。\"}");
    Check(Until(()=>!share.IsEnabled&&Invite()==null),"Losing the temporary connection closes stale QR and disables copy");
    controlView.HandleLine("{\"type\":\"ready\",\"publicReady\":true,\"message\":\"ready\"}");
    Check(Until(()=>share.IsEnabled),"New publication enables sharing again");
    Click(share);Check(Until(()=>Invite()!=null),"New connection can reopen QR");
    using var capture=File.Create(Path.Combine(output,"embedded-management.png"));var preview=view.CoreWebView2.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,capture);Check(Until(()=>preview.IsCompleted)&&preview.IsCompletedSuccessfully,"Embedded management content can be captured for visual verification");
    ClickToggle();
    Check(Until(()=>Equals(toggle.Content,"停止中…"))&&!toggle.IsEnabled,"Stop is disabled during shutdown");
    Check(Until(()=>Equals(toggle.Content,"まとめて準備")&&toggle.IsEnabled)&&controlView.CanConfigure,"Stop restores preparation and configuration");
    Check(Invite()==null,"Explicit stop closes QR");
    File.WriteAllText(Path.Combine(fakeTools.Parent!.FullName,"fixed-public.json"),System.Text.Json.JsonSerializer.Serialize(new{site=longest,key="never-copy-this"}));
    controlView.SelectMode(ConnectionMode.Fixed);Click(share);
    Check(Until(()=>Invite()?.IsVisible==true)&&copies.Last()==longest&&ReadQr.Decode((BitmapSource)Find<Image>(Invite()!).Single().Source)==longest,
      "Saved fixed URL uses the long QR format without the connection key");
    controlView.SelectMode(ConnectionMode.Local);
    Check(Invite()==null&&!share.IsEnabled,"Switching to local closes the invitation and disables sharing");
   }
   finally{
    var shutdown=controlView.ShutdownAsync();Until(()=>shutdown.IsCompleted);testWindow.Close();listener.Stop();
   }
   var fixture=Path.Combine(output,"job-fixture.cjs");File.WriteAllText(fixture,"const {spawn}=require('node:child_process');const rl=require('node:readline').createInterface({input:process.stdin});let child;rl.on('line',line=>{if(line==='spawn'){child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',windowsHide:true});console.log(child.pid)}else if(line==='stop')process.exit(0)});console.log('ready');");
   Process Start(){var info=new ProcessStartInfo("node.exe"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true};info.ArgumentList.Add(fixture);return Process.Start(info)!;}
   using var parent=Start();using var control=Start();OwnedServiceJob? job=null;Process? child=null;
   try
   {
    Check(parent.StandardOutput.ReadLine()=="ready"&&control.StandardOutput.ReadLine()=="ready","Owned fixtures wait before any descendant is created");
    job=new OwnedServiceJob(parent);parent.StandardInput.WriteLine("spawn");parent.StandardInput.Flush();var childId=int.Parse(parent.StandardOutput.ReadLine()!);child=Process.GetProcessById(childId);_ = child.Handle;
    job.Dispose();job=null;Check(parent.WaitForExit(5000)&&child.WaitForExit(5000),"Closing the private job terminates the owned service and its descendant");
    Check(!control.HasExited,"A separately started process is unaffected by the owned job");
   }
   finally{job?.Dispose();child?.Dispose();if(!parent.HasExited){parent.StandardInput.WriteLine("stop");parent.StandardInput.Flush();parent.WaitForExit(5000);}if(!control.HasExited){control.StandardInput.WriteLine("stop");control.StandardInput.Flush();control.WaitForExit(5000);}}
   Console.WriteLine(checks+" native unified controller checks passed.");return 0;
  }
  catch(Exception e){Console.Error.WriteLine(e);return 1;}
 }
}
