Set ws = CreateObject("WScript.Shell")
ws.CurrentDirectory = "D:\MyTools\zlf\dsh-tdx\web\app"
ws.Run "cmd /c ""D:\MyTools\zlf\dsh-tdx\web\app\query-holdings-auto.bat""", 0, False
