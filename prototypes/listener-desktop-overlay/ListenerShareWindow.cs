using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace ListenerDesktop;

// This window only receives the validated public URL, never the connection key.
sealed class ListenerShareWindow : Window
{
    static readonly Brush Green=new SolidColorBrush(Color.FromRgb(32,105,85));
    static readonly Brush Muted=new SolidColorBrush(Color.FromRgb(74,97,90));
    readonly TextBlock feedback=Label("",14,Green);
    readonly TextBlock hint=Label("",14,Muted);
    internal string Address { get; }

    internal static BitmapSource RenderCode(string url)
    {
        var qr=ListenerQr.Encode(url);
        int n=qr.GetLength(0), scale=300/(n+8), side=(n+8)*scale;
        var pixels=new byte[side*side];
        Array.Fill(pixels,(byte)255);
        // Four white modules on every side. Draw each module as an integer number of pixels.
        for(int row=0;row<n;row++)
            for(int col=0;col<n;col++)
                if(qr[row,col])
                    for(int i=0;i<scale;i++)
                        Array.Clear(pixels,((row+4)*scale+i)*side+(col+4)*scale,scale);
        var source=BitmapSource.Create(side,side,96,96,PixelFormats.Gray8,null,pixels,side);
        source.Freeze();
        return source;
    }

    static TextBlock Label(string text,int size,Brush ink)=>new(){
        Text=text,FontSize=size,Foreground=ink,TextWrapping=TextWrapping.Wrap,LineHeight=size*1.5
    };

    internal ListenerShareWindow(string url,ConnectionMode mode,Func<Task> copyAgain)
    {
        Address=url;
        Title="リスナーURLの確認";
        WindowStartupLocation=WindowStartupLocation.CenterOwner;
        Width=432;MinWidth=350;MinHeight=340;MaxHeight=SystemParameters.WorkArea.Height;
        SizeToContent=SizeToContent.Height;
        ResizeMode=ResizeMode.CanResizeWithGrip;
        ShowInTaskbar=false;
        UseLayoutRounding=true;
        FontFamily=new FontFamily("Yu Gothic UI");FontSize=14;
        Background=Brushes.White;
        var body=new StackPanel{Margin=new Thickness(22,16,22,18)};
        Content=new ScrollViewer{Content=body,Background=Brushes.White,VerticalScrollBarVisibility=ScrollBarVisibility.Auto};
        var heading=Label("スマホで参加を確認",21,new SolidColorBrush(Color.FromRgb(28,57,48)));
        heading.FontWeight=FontWeights.SemiBold;
        body.Children.Add(heading);
        body.Children.Add(hint);
        var qr=new Image { Source=RenderCode(url),Stretch=Stretch.Uniform,StretchDirection=StretchDirection.DownOnly,
            HorizontalAlignment=HorizontalAlignment.Center,Margin=new Thickness(0,6,0,6),SnapsToDevicePixels=true };
        RenderOptions.SetBitmapScalingMode(qr,BitmapScalingMode.NearestNeighbor);
        System.Windows.Automation.AutomationProperties.SetName(qr,"リスナー参加用のQRコード");
        body.Children.Add(qr);
        var label=Label(mode==ConnectionMode.Quick?"一時URL　再接続すると変わります":"固定URL　ChatGPT Sites",13,Muted);
        body.Children.Add(label);
        var link=new TextBox{Text=url,IsReadOnly=true,TextWrapping=TextWrapping.Wrap,FontSize=15,
            Foreground=Green,Background=new SolidColorBrush(Color.FromRgb(240,247,243)),BorderThickness=new Thickness(0),
            Padding=new Thickness(9,7,9,7),Margin=new Thickness(0,4,0,6)};
        System.Windows.Automation.AutomationProperties.SetName(link,"リスナーURL");
        body.Children.Add(link);
        body.Children.Add(feedback);
        var hide=new CheckBox{Content="画面キャプチャから除外する",IsChecked=true,Margin=new Thickness(0,12,0,0),
            ToolTip="この確認窓だけが対象です。配信前にOBSのプレビューでも確認してください。"};
        void ApplyCapture()
        {
            if(Native.SetWindowDisplayAffinity(new WindowInteropHelper(this).Handle,hide.IsChecked==true?0x11u:0u))return;
            hide.IsChecked=false;hide.IsEnabled=false;hide.Content="除外できません。画面共有にご注意ください。";
        }
        SourceInitialized+=(_,_)=>ApplyCapture();
        hide.Click+=(_,_)=>ApplyCapture();
        body.Children.Add(hide);
        var buttons=new WrapPanel{Margin=new Thickness(0,16,0,0)};
        var again=new Button{Content="もう一度コピー",Padding=new Thickness(16,7,16,7),Background=Green,
            Foreground=Brushes.White,BorderBrush=Green,Margin=new Thickness(0,0,8,0)};
        again.Click+=async(_,_)=>await copyAgain();
        var close=new Button{Content="閉じる",Padding=new Thickness(18,7,18,7),Background=Brushes.White,BorderBrush=Green,Foreground=Green};
        close.Click+=(_,_)=>Close();
        PreviewKeyDown+=(_,e)=>{if(e.Key==Key.Escape){e.Handled=true;Close();}};
        buttons.Children.Add(again);buttons.Children.Add(close);body.Children.Add(buttons);
    }

    internal void ShowResult(bool copied,bool connected)
    {
        feedback.Foreground=copied?Green:Muted;
        feedback.Text=copied?"リスナーURLをコピーしました。":"コピーを確認できませんでした。URL欄から手動でコピーできます。";
        hint.Text=connected?"カメラで読み取り、参加受付がONのときに「参加する」を押します。":
            "現在は未接続です。参加を試すには「まとめて準備」の後に受付をONにしてください。";
    }
}
