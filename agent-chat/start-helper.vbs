' Start the XPOLAR agent-chat helper with no console window.
' Arguments: node.exe  helper.mjs  [dataDir]
Option Explicit
Dim sh, nodePath, helperPath, dataDir, cmd
If WScript.Arguments.Count < 2 Then WScript.Quit 1
nodePath = WScript.Arguments(0)
helperPath = WScript.Arguments(1)
Set sh = CreateObject("WScript.Shell")
If WScript.Arguments.Count >= 3 Then
  dataDir = WScript.Arguments(2)
  sh.Environment("PROCESS")("LITERATURE_ZOTERO_MCP_DATA_DIR") = dataDir
End If
sh.Environment("PROCESS")("AGENT_CHAT_HELPER_CHILD") = "1"
cmd = """" & nodePath & """ """ & helperPath & """"
' 0 = hidden window, False = do not wait
sh.Run cmd, 0, False
WScript.Quit 0
