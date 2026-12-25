using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;

namespace ListenerDesktop;

sealed class LocalGuide : Window
{
    // Separate from the old setup-seen marker: viewing a guide isn't opting out.
    static string Preference(string directory)=>Path.Combine(directory,"hide-local-guide");
    internal static bool Suppressed(string directory)=>File.Exists(Preference(directory));

    internal LocalGuide(string directory, Action openConnectionSettings)
    {
        Title="ローカル動作確認";
        WindowStartupLocation=WindowStartupLocation.Manual;
        ShowInTaskbar=false;
        ResizeMode=ResizeMode.CanResizeWithGrip;
        SizeToContent=SizeToContent.Height;
        Width=410;
        MinWidth=320;
        MinHeight=260;
        ContentRendered+=PlaceBesideOwner;
        FontFamily=new FontFamily("Yu Gothic UI");
        FontSize=14;
        Background=Brushes.White;
        var green=new SolidColorBrush(Color.FromRgb(32,105,85));
        Foreground=new SolidColorBrush(Color.FromRgb(28,57,48));
        var body=new StackPanel{Margin=new Thickness(20,16,20,20)};
        var scroll=new ScrollViewer{Content=body,VerticalScrollBarVisibility=ScrollBarVisibility.Auto};
        Content=scroll;
        var heading=new TextBlock{Text=Title,FontSize=23,FontWeight=FontWeights.SemiBold};
        body.Children.Add(heading);
        var notice=new TextBlock{TextWrapping=TextWrapping.Wrap,LineHeight=23,Foreground=green};
        body.Children.Add(new Border{
            Background=new SolidColorBrush(Color.FromRgb(234,245,238)),CornerRadius=new CornerRadius(8),
            Margin=new Thickness(0,14,0,6),Padding=new Thickness(14,10,14,10),
            Child=notice});
        var steps=new StackPanel();
        body.Children.Add(steps);
        void Step(int number,string text)
        {
            var row=new DockPanel{Margin=new Thickness(0,10,0,0)};
            row.Children.Add(new TextBlock{Text=number.ToString(),Width=26,FontWeight=FontWeights.Bold,Foreground=green,LineHeight=22});
            row.Children.Add(new TextBlock{Text=text,TextWrapping=TextWrapping.Wrap,LineHeight=22});
            steps.Children.Add(row);
        }
        var changePage=new Button{Margin=new Thickness(0,16,0,0),Padding=new Thickness(8,8,8,8),
            Background=Brushes.White,Foreground=green,BorderBrush=green,FontWeight=FontWeights.SemiBold};
        body.Children.Add(changePage);
        bool connecting=false;
        void ShowPage(bool connection)
        {
            connecting=connection;
            steps.Children.Clear();
            Title=heading.Text=connection?"公開URLの接続ガイド":"ローカル動作確認";
            if(connection)
            {
                notice.Text="初めての方は「接続設定」で参加ページを作る準備から始めます。登録済みなら手順3へ進んでください。";
                Step(1,"「まとめて準備」を実行済みの場合は、「配信・参加管理」で「まとめて停止」を押します。");
                Step(2,"「新しい参加ページを準備する」を押し、画面の手順でキーを生成して固定URLを保存します。ページとキーをお持ちなら「作成済みの参加ページを登録する」を開きます。");
                Step(3,"「接続ツールあり」を確認し、「配信・参加管理」で「まとめて準備」を押します。");
                Step(4,"固定URLへの接続が完了したら「参加をONにする」を押し、「リスナーURLをコピー」で取得したURLを共有します。");
                changePage.Content="ローカル動作確認に戻る";
            }
            else
            {
                var registered=File.Exists(Path.Combine(Path.GetDirectoryName(directory)!,"listener-gateway","fixed-public.json"));
                notice.Text=registered
                    ?"固定URLの設定があります。「まとめて準備」を押すと外部接続も試みます。参加受付は別途ONにしてください。"
                    :"「固定URLが未設定」と表示されても、このPCでキャラクターやスタンプの操作、OBSでの表示を確認できます。";
                Step(1,"「配信・参加管理」で「まとめて準備」を押します。準備が終わると同じボタンが「まとめて停止」に変わります。");
                Step(2,"「表示設定」→「表示テスト開始」で位置を確認したら「表示テスト終了」を押します。");
                Step(3,"「配信・参加管理」に戻り、「参加をONにする」→「受付パネルを開く」→「参加する」の順に押します。");
                Step(4,"OBSでは「表示設定」→「キャラクターの表示設定・OBSプレビュー」にあるURLと幅・高さをブラウザソースに指定します。");
                changePage.Content="公開URLの接続ガイドへ進む";
            }
            scroll.ScrollToTop();
        }
        changePage.Click+=(_,_)=>{
            ShowPage(!connecting);
            if(connecting)openConnectionSettings();
        };
        ShowPage(false);
        body.Children.Add(new TextBlock{Text="この案内を開いたまま操作できます。閉じた後は「使い方」から開き直せます。",
            TextWrapping=TextWrapping.Wrap,FontSize=13,Foreground=Brushes.DimGray,Margin=new Thickness(0,18,0,0)});
        var footer=new DockPanel{Margin=new Thickness(0,16,0,0)};
        var hide=new CheckBox{Content="次から表示しない",IsChecked=Suppressed(directory),VerticalAlignment=VerticalAlignment.Center};
        var close=new Button{Content="閉じる",Background=green,Foreground=Brushes.White,BorderBrush=green,
            Padding=new Thickness(22,7,22,7),IsDefault=true};
        close.Click+=(_,_)=>Close();
        PreviewKeyDown+=(_,e)=>{if(e.Key==System.Windows.Input.Key.Escape){e.Handled=true;Close();}};
        DockPanel.SetDock(close,Dock.Right);
        footer.Children.Add(close);footer.Children.Add(hide);body.Children.Add(footer);
        Closing+=(_,_)=>{
            bool skip=hide.IsChecked==true;
            if(skip==Suppressed(directory))return;
            try{
                if(skip){
                    Directory.CreateDirectory(directory);
                    File.WriteAllText(Preference(directory),"1");
                }else File.Delete(Preference(directory));
            }catch(Exception ex) when(ex is IOException or UnauthorizedAccessException){
                MessageBox.Show(this,"案内の表示設定を保存できませんでした。保存先の書き込み権限を確認してください。",Title);
            }
        };
    }

    void PlaceBesideOwner(object? sender,EventArgs e)
    {
        ContentRendered-=PlaceBesideOwner;
        if(Owner==null)return;
        var owner=new WindowInteropHelper(Owner).Handle;
        var handle=new WindowInteropHelper(this).Handle;
        if(!Native.GetWindowRect(owner,out var main)||!Native.GetWindowRect(handle,out var box))return;
        // Screen and HWND coordinates are both physical pixels, including on secondary monitors.
        var work=System.Windows.Forms.Screen.FromHandle(owner).WorkingArea;
        int gap=8, spaceRight=work.Right-main.Right-gap, spaceLeft=main.Left-work.Left-gap;
        int width=box.Right-box.Left, height=Math.Min(box.Bottom-box.Top,work.Height);
        int min=(int)Math.Ceiling(MinWidth*VisualTreeHelper.GetDpi(this).DpiScaleX);
        int available=Math.Max(spaceRight,spaceLeft);
        if(available>=min)width=Math.Min(width,available);
        int x=spaceRight>=width?main.Right+gap:spaceLeft>=width?main.Left-gap-width:work.Right-width;
        int y=Math.Clamp(main.Top,work.Top,work.Bottom-height);
        Native.SetWindowPos(handle,IntPtr.Zero,Math.Max(work.Left,x),y,width,height,0x0014);
    }
}

sealed class SetupPage : ScrollViewer
{
    static readonly Brush Ink = new SolidColorBrush(Color.FromRgb(28, 57, 48));
    static readonly Brush Green = new SolidColorBrush(Color.FromRgb(32, 105, 85));
    static readonly Brush Muted = new SolidColorBrush(Color.FromRgb(77, 99, 92));
    static readonly Brush Line = new SolidColorBrush(Color.FromRgb(211, 226, 217));
    readonly string gateway, config;
    readonly Func<bool> canConfigure;
    readonly TextBlock state = Paragraph(""), result = Paragraph("");
    readonly TextBox site = new() { MaxLength=200, Padding=new Thickness(9,6,9,6) };
    readonly PasswordBox key = new() { Padding=new Thickness(9,6,9,6) };
    readonly Expander registration = new();
    readonly CheckBox replace = new() { Content="保存済みの接続設定を置き換える", Margin=new Thickness(0,10,0,0) };
    readonly Button save = ActionButton("接続設定を保存");
    readonly Button create = ActionButton("新しい参加ページを準備する");
    readonly Button copy = ActionButton("サイト作成の依頼文をコピー");
    readonly StackPanel instructions = new() { Visibility=Visibility.Collapsed };
    readonly Label keyLabel = new() { Content="中継サイトの接続キー（BRIDGE_KEY）" };
    readonly TextBlock hint = Paragraph("");
    string? draft;
    string DraftPath => Path.Combine(gateway,"pending-site.key");
    internal SetupPage(string directory, Func<bool> canConfigure)
    {
        this.canConfigure=canConfigure;
        gateway=Path.Combine(Path.GetDirectoryName(directory)!,"listener-gateway");
        config=Path.Combine(gateway,"fixed-public.json");
        VerticalScrollBarVisibility=ScrollBarVisibility.Auto;
        HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled;
        var body=new StackPanel { MaxWidth=840, Margin=new Thickness(24,22,24,30) };
        Content=body;
        body.Children.Add(Paragraph("リスナー君（仮）",14,Green,true));
        body.Children.Add(Paragraph("接続設定",26,Ink,true));
        body.Children.Add(Paragraph("インターネット経由でリスナーを招待するときに設定します。"));

        var remote=Card(body,"リスナーを招待する  ·  ChatGPT Sites");
        remote.Children.Add(Paragraph("配信者が固定URLを作るには、Sites で一般公開できるアカウントと専用の中継サイトが必要です。一般公開された参加ページを使うリスナーはログイン不要です。"));
        remote.Children.Add(state);
        remote.Children.Add(create);
        create.Click+=(_,_)=>PrepareSite();
        instructions.Children.Add(Paragraph("1　このPCで接続キーを用意しました。下のボタンで依頼文をコピーします。接続キーそのものはコピーされません。"));
        instructions.Children.Add(copy);
        copy.Click+=(_,_)=>{
            if(draft==null)return;
            try { Clipboard.SetText(RequestText(draft)); hint.Text="コピーしました。チャットには依頼文と Listener-Site.zip だけを送ってください。"; }
            catch(System.Runtime.InteropServices.ExternalException){hint.Text="コピーできませんでした。もう一度お試しください。";}
        };
        instructions.Children.Add(hint);
        instructions.Children.Add(Paragraph("2　Sites が使える新しいチャットに、起動ファイルと同じフォルダーの Listener-Site.zip を添付して依頼文を貼ります。既存サイトを選ばず、新規サイトの内容・公開範囲を確認してください。"));
        instructions.Children.Add(Paragraph("3　一般公開後、参加ページのURLを下に貼って保存します。会話の共有リンクは使えません。保存前に閉じた場合は、同じフォルダーで準備を再開できます。"));
        remote.Children.Add(instructions);
        registration.Margin=new Thickness(0,10,0,0);
        registration.Header="作成済みの参加ページを登録する";
        registration.Foreground=Ink;
        var form=new StackPanel { Margin=new Thickness(18,6,0,0) };
        registration.Content=form;
        form.Children.Add(new Label { Content="参加ページの固定URL（https://名前.ワークスペース.chatgpt.site）",Target=site });
        form.Children.Add(site);
        keyLabel.Target=key;
        form.Children.Add(keyLabel);
        form.Children.Add(key);
        form.Children.Add(Paragraph("ChatGPT のパスワードや API キーは使いません。接続キーはこのPCの data フォルダーに保存されます。共有しないでください。",13));
        form.Children.Add(replace);
        save.Click+=(_,_)=>Save();
        form.Children.Add(save);
        remote.Children.Add(registration);
        remote.Children.Add(result);
        remote.Children.Add(Paragraph("接続ツールの準備は README.md を参照してください。通常版と分けて試す手順は「別添・接続テスト.md」にあります。",13));
        remote.Children.Add(Paragraph("この画面ではサイトの新規作成や外部接続は行いません。登録後の接続は「まとめて準備」で開始します。",13));
    }

    static TextBlock Paragraph(string text,double size=14,Brush? color=null,bool bold=false) =>
        new() { Text=text,TextWrapping=TextWrapping.Wrap,FontSize=size,LineHeight=size*1.55,
            FontWeight=bold?FontWeights.SemiBold:FontWeights.Normal,Foreground=color??Muted,Margin=new Thickness(0,3,0,0) };
    static Button ActionButton(string text) =>
        new() { Content=text,HorizontalAlignment=HorizontalAlignment.Left,Padding=new Thickness(18,8,18,8),
            Margin=new Thickness(0,12,0,0),Background=Brushes.White,BorderBrush=Line,Foreground=Ink };
    static StackPanel Card(Panel parent,string title)
    {
        var panel=new StackPanel();
        panel.Children.Add(Paragraph(title,18,Ink,true));
        parent.Children.Add(new Border { Child=panel,Background=Brushes.White,Padding=new Thickness(22,14,22,18),
            CornerRadius=new CornerRadius(12),Margin=new Thickness(0,14,0,0),BorderBrush=Line,BorderThickness=new Thickness(1) });
        return panel;
    }

    internal static string RequestText(string secret)
    {
        var digest=Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(secret))).ToLowerInvariant();
        return "添付の Listener-Site.zip から、ChatGPT Sites でリスナー用の参加ページを新規作成してください。既存サイトや既存DBは変更しないでください。"
            +"同梱の README.md に従い、新規の D1 とサーバー側の環境変数 LISTENER_KEY_SHA256="+digest
            +" を設定してから非公開で動作を確認してください。これは照合用の値です。接続キー本体は不要です。"
            +"一般公開する前に私の確認を取り、公開後に参加ページのルートURLを教えてください。設定できない場合は公開せず、理由を教えてください。";
    }

    void PrepareSite()
    {
        if(!canConfigure()||File.Exists(config)){RefreshStatus();return;}
        try
        {
            Directory.CreateDirectory(gateway);
            if(!File.Exists(DraftPath))
            {
                using var file=new FileStream(DraftPath,FileMode.CreateNew,FileAccess.Write,FileShare.None);
                file.Write(Encoding.ASCII.GetBytes(Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()));
            }
            var value=File.ReadAllText(DraftPath);
            if(!ValidKey(value))throw new IOException();
            draft=value;
            key.Clear();site.Clear();
            instructions.Visibility=Visibility.Visible;
            keyLabel.Visibility=key.Visibility=Visibility.Collapsed;
            registration.Header="新しい参加ページの固定URLを登録する";
            registration.IsExpanded=true;
            create.Visibility=Visibility.Collapsed;
            result.Text="";
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException)
        {
            result.Foreground=Brushes.Firebrick;
            result.Text="作成途中の接続キーを読み書きできません。保存先と pending-site.key を確認してください。";
        }
    }

    internal void ClearSecret()
    {
        draft=null;
        instructions.Visibility=Visibility.Collapsed;
        keyLabel.Visibility=key.Visibility=Visibility.Visible;
        registration.Header="作成済みの参加ページを登録する";
        hint.Text="";
        key.Clear();
        replace.IsChecked=false;
    }

    static bool ValidSite(string url) => Regex.IsMatch(url,@"\Ahttps://[a-z0-9-]+\.[a-z0-9-]+\.chatgpt\.site\z")
        && Uri.TryCreate(url,UriKind.Absolute,out var parsed)&&parsed.Host.Split('.').All(label=>label.Length<=63&&!label.StartsWith('-')&&!label.EndsWith('-'));
    static bool ValidKey(string value)=>Regex.IsMatch(value,@"\A[a-f0-9]{64}\z");

    internal void RefreshStatus()
    {
        bool exists=File.Exists(config);
        string status="固定URL 未登録";
        if(exists)
        {
            status="保存済みの接続設定を確認してください";
            try
            {
                using var doc=JsonDocument.Parse(File.ReadAllText(config));
                var entry=doc.RootElement;
                if(entry.TryGetProperty("site",out var address)&&ValidSite(address.GetString()??"")&&
                   entry.TryGetProperty("key",out var secret)&&ValidKey(secret.GetString()??""))
                {
                    site.Text=address.GetString();
                    status="固定URL 登録済み  ·  "+site.Text;
                }
            }
            catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException){}
        }
        bool tool=File.Exists(Path.Combine(gateway,"tools","cloudflared.exe"));
        state.Foreground=Green;
        state.Text=status+Environment.NewLine+(tool?"接続ツールあり（接続先は未検証）":"外部接続には data/listener-gateway/tools/cloudflared.exe が別途必要です。");
        replace.Visibility=exists?Visibility.Visible:Visibility.Collapsed;
        save.IsEnabled=canConfigure();
        create.Visibility=exists||draft!=null?Visibility.Collapsed:Visibility.Visible;
        create.IsEnabled=save.IsEnabled;
        create.Content=File.Exists(DraftPath)?"新しい参加ページの準備を再開する":"新しい参加ページを準備する";
        result.Foreground=Muted;
        result.Text=save.IsEnabled?"":"接続設定を変更するには、先に「配信・参加管理」で「まとめて停止」を押してください。";
    }

    void Save()
    {
        result.Foreground=Brushes.Firebrick;
        var url=site.Text.Trim().TrimEnd('/').ToLowerInvariant();
        var secret=draft??key.Password.Trim();
        if(!canConfigure()){RefreshStatus();return;}
        if(!ValidSite(url)){
            result.Text=!url.StartsWith("https://",StringComparison.Ordinal)
                ?"参加ページのURLを https:// から入力してください。"
                :"対応する参加ページのURLではありません。https://名前.ワークスペース.chatgpt.site の形式で、末尾のパスやクエリを除いて入力してください。";
            return;
        }
        if(!ValidKey(secret)){result.Text="接続キーは半角数字と小文字の a～f で構成された64文字です。";return;}
        var overwrite=draft==null&&replace.IsVisible&&replace.IsChecked==true;
        if(File.Exists(config)&&!overwrite){result.Text="登録済みの設定を変更する場合は、置き換えにチェックを入れてください。";return;}
        var temp=config+"."+Guid.NewGuid().ToString("N")+".tmp";
        try
        {
            Directory.CreateDirectory(gateway);
            try
            {
                File.WriteAllText(temp,JsonSerializer.Serialize(new{site=url,key=secret}));
                File.Move(temp,config,overwrite);
            }
            finally{File.Delete(temp);}
            if(draft!=null)
            {
                try{File.Delete(DraftPath);}catch(Exception e) when(e is IOException or UnauthorizedAccessException){}
            }
            ClearSecret();registration.IsExpanded=false;
            RefreshStatus();
            result.Foreground=Green;
            result.Text="接続設定を保存しました。接続先とキーの照合はまだ行っていません。";
        }
        catch(Exception e) when(e is IOException or UnauthorizedAccessException)
        { result.Text="設定を保存できません。フォルダーへの書き込み権限を確認してください。"; }
    }
}
