using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("モンじゃん！")]
[assembly: AssemblyProduct("モンじゃん！")]
[assembly: AssemblyDescription("モンじゃん！ ゲーム起動用")]

internal static class Launcher
{
    const string Title = "モンじゃん！";

    // 接続コードやAPIキーを含む可能性がある端末の出力は保存しない。
    static int Report(int code, string message)
    {
        try
        {
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Monjan");
            Directory.CreateDirectory(folder);
            string path = Path.Combine(folder, "launcher.log");
            File.AppendAllText(path, DateTime.Now.ToString("s") + " [" + code + "] " + message + Environment.NewLine);
            message += "\n\n起動ログ\n" + path;
        }
        catch (Exception) { }
        MessageBox.Show(message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        return code;
    }

    [STAThread]
    static int Main()
    {
        bool first;
        using (var instance = new Mutex(false, @"Local\Monjan.Desktop.Launcher", out first))
        {
            if (!first) return Report(10, "すでに起動中です。Alt + Tab でゲーム画面を確認してください。");
            string dir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "generator");
            string python = Path.Combine(dir, @".venv\Scripts\python.exe");
            if (!File.Exists(Path.Combine(dir, @"app\desktop.py")) ||
                !File.Exists(Path.Combine(dir, @"static\battle\index.html")))
                return Report(11, "ゲーム本体が見つかりません。exe は generator フォルダーの隣に置いてください。");
            if (!File.Exists(python))
                return Report(12, "Python 環境が見つかりません。SETUP.md に沿って generator の .venv を準備してください。");

            var start = new ProcessStartInfo(python, "-X utf8 -m app.desktop") {
                WorkingDirectory = dir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };
            start.EnvironmentVariables["MONJAN_OPS"] = "1";
            try
            {
                using (var game = new Process { StartInfo = start })
                {
                    game.Start();
                    game.BeginOutputReadLine();
                    game.BeginErrorReadLine();
                    while (!game.WaitForExit(1000)) { }
                    switch (game.ExitCode)
                    {
                        case 0: return 0;
                        case 20: return Report(20, "ゲーム用のポートが使用中です。すでに起動していないか確認してください。");
                        case 21: return Report(21, "Edge または Chrome が見つかりません。KIOSK_BROWSER の設定を確認してください。");
                        case 22: return Report(22, "ゲーム画面を開けません。以前のゲーム画面を閉じてから、もう一度起動してください。");
                        case 23: return Report(23, "KIOSK_MODE がオフです。全画面で遊ぶには generator の .env で KIOSK_MODE=true にしてください。");
                        default: return Report(game.ExitCode, "ゲームを起動できませんでした。詳しい内容はプロジェクト直下で .\\start を実行して確認できます。");
                    }
                }
            }
            catch (Exception e)
            {
                return Report(13, "起動処理でエラーが発生しました。" + e.GetType().Name);
            }
        }
    }
}
