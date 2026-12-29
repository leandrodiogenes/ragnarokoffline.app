' Backup diario do Ragnarok Offline, sem janela. Chamado de hora em hora pela tarefa agendada
' "Ragnarok Offline Backup". So trabalha com o jogo aberto; avisa se passar 3 dias sem backup bom.
Set sh = CreateObject("WScript.Shell")
folder = Replace(CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName), "\", "/")
code = sh.Run("""" & "C:\Program Files\Git\bin\bash.exe" & """ -lc ""bash '" & folder & "/backup.sh' daily""", 0, True)
If code = 3 Then sh.Popup "O backup automatico do Ragnarok Offline falha ha mais de 3 dias. Veja o backup.log na pasta de backups ou peca ajuda ao Claude.", 30, "Ragnarok Offline", 48
WScript.Quit code
