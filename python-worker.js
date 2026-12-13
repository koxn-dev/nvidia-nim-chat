'use strict';
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';
const emit=self.postMessage.bind(self);
let pyodidePromise=null;
const PYODIDE_URL='https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
function getRuntime(){
 if(!pyodidePromise)pyodidePromise=loadPyodide({indexURL:PYODIDE_URL}).then(async py=>{
  emit({type:'ready'});
  return py;
 }).catch(error=>{pyodidePromise=null;emit({type:'init_error',error:String(error&&error.message||error)});throw error;});
 return pyodidePromise;
}
const PACKAGE_ALLOWLIST=new Set(['numpy','pandas','matplotlib','scipy','sympy','pillow']);
function detectedPackages(code,requested){
 const packages=new Set();
 for(const name of requested||[])if(PACKAGE_ALLOWLIST.has(name))packages.add(name);
 const addModule=raw=>{
  const module=String(raw||'').trim().split(/\s+as\s+/i)[0].split(/[.;\s]/)[0].toLowerCase();
  if(module==='pil')packages.add('pillow');
  else if(PACKAGE_ALLOWLIST.has(module))packages.add(module);
 };
 for(const rawLine of String(code||'').split(/\r?\n/)){
  const line=rawLine.replace(/#.*$/,'');
  const direct=line.match(/^\s*import\s+(.+)$/);
  if(direct)direct[1].split(',').forEach(addModule);
  const from=line.match(/^\s*from\s+([A-Za-z_][A-Za-z0-9_.]*)\s+import\b/);
  if(from)addModule(from[1]);
 }
 if(packages.has('matplotlib')||packages.has('pandas')||packages.has('scipy'))packages.add('numpy');
 return ['numpy','pandas','matplotlib','scipy','sympy','pillow'].filter(name=>packages.has(name)).map(name=>name==='pillow'?'Pillow':name);
}
function lockdown(){
 const blocked=['onmessage','fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','Worker','SharedWorker','indexedDB','caches','localStorage','sessionStorage','open','close','navigator','location','postMessage','addEventListener','removeEventListener'];
 for(const name of blocked){try{self[name]=undefined;}catch(_){}}
 for(let proto=Object.getPrototypeOf(self);proto;proto=Object.getPrototypeOf(proto)){
  for(const name of blocked){
   try{if(Object.prototype.hasOwnProperty.call(proto,name))Object.defineProperty(proto,name,{value:undefined,configurable:true,writable:false});}catch(_){}
  }
 }
}
async function run(data){
 const py=await getRuntime();
  const packages=detectedPackages(data.code,data.packages);
 if(packages.length)await py.loadPackage(packages);
 lockdown();
 emit({type:'started',id:data.id});
 const setup=String.raw`import os, sys, io, json, traceback, contextlib, pathlib, builtins as _builtins
os.environ["MPLBACKEND"] = "Agg"
root = pathlib.Path("/workspace")
root.mkdir(exist_ok=True)
for item in list(root.iterdir()):
    if item.is_dir():
        import shutil
        shutil.rmtree(item)
    else:
        item.unlink()
os.chdir(root)
_stdout = io.StringIO()
_stderr = io.StringIO()
_USER_MODULE_ALLOWLIST = {
    "numpy", "pandas", "matplotlib", "scipy", "sympy", "PIL",
    "math", "statistics", "random", "decimal", "fractions",
    "collections", "itertools", "functools", "operator", "datetime",
    "re", "json", "csv", "textwrap", "typing", "time"
}
_REAL_IMPORT = __import__
def _restricted_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level != 0 or not isinstance(name, str):
        raise ImportError("このPython環境では相対importを利用できません")
    root_module = name.split(".", 1)[0]
    if root_module not in _USER_MODULE_ALLOWLIST:
        raise ImportError("このPython環境では '" + root_module + "' のimportは許可されていません")
    return _REAL_IMPORT(name, globals, locals, fromlist, level)

_WORKSPACE_ROOT = root.resolve()
_ORIGINAL_OPEN = _builtins.open
def _workspace_open(file, mode="r", *args, **kwargs):
    if not isinstance(file, (str, os.PathLike)):
        raise PermissionError("ファイル操作は /workspace 内のパスのみ利用できます")
    candidate = pathlib.Path(file)
    if not candidate.is_absolute():
        candidate = _WORKSPACE_ROOT / candidate
    resolved = candidate.resolve()
    if resolved != _WORKSPACE_ROOT and _WORKSPACE_ROOT not in resolved.parents:
        raise PermissionError("ファイル操作は /workspace 内に限定されています")
    return _ORIGINAL_OPEN(resolved, mode, *args, **kwargs)

_safe_builtins = dict(_builtins.__dict__)
for _blocked_builtin in ("eval", "exec", "compile", "breakpoint", "input", "help"):
    _safe_builtins.pop(_blocked_builtin, None)
_safe_builtins["__import__"] = _restricted_import
_safe_builtins["open"] = _workspace_open
_namespace = {"__name__": "__main__", "__builtins__": _safe_builtins}
_error = None
_result = None
with contextlib.redirect_stdout(_stdout), contextlib.redirect_stderr(_stderr):
    try:
        exec(compile(_nim_user_code, "<nim-studio-python>", "exec"), _namespace, _namespace)
        _result = _namespace.get("result", None)
    except BaseException:
        _error = traceback.format_exc(limit=8)
_files = []
for path in root.rglob("*"):
    if path.is_file() and not path.is_symlink():
        relative = str(path.relative_to(root))
        size = path.stat().st_size
        _files.append({"path": relative, "size": size})
json.dumps({
    "stdout": _stdout.getvalue()[-16000:],
    "stderr": _stderr.getvalue()[-8000:],
    "result": repr(_result)[:8000] if _result is not None else "(result変数なし)",
    "error": _error,
    "files": _files
}, ensure_ascii=False)`;
 py.globals.set('_nim_user_code',String(data.code||''));
 let report;
 try{report=JSON.parse(await py.runPythonAsync(setup));}
 catch(error){throw new Error('Pythonランタイムエラー: '+String(error&&error.message||error));}
 if(report.error)throw new Error(report.error.slice(0,8000));
 if(report.files.length>12)throw new Error('生成ファイルは12個以下にしてください');
 const files=[],totalLimit=20*1024*1024;let total=0;
 for(const entry of report.files){
  if(entry.size>10*1024*1024)throw new Error(entry.path+' は10 MiBを超えています');
  total+=entry.size;if(total>totalLimit)throw new Error('生成ファイル合計は20 MiB以下にしてください');
  const path='/workspace/'+entry.path;
  const bytes=py.FS.readFile(path);
  const buffer=bytes.slice().buffer;
  files.push({name:entry.path,buffer});
 }
 return {stdout:report.stdout,stderr:report.stderr,result:report.result,files,packages};
}
getRuntime().catch(()=>{});
self.addEventListener('message',async event=>{
 const data=event.data||{},id=data.id,transfer=[];
 try{
  const result=await run(data);
  const payloadFiles=result.files.map(file=>{transfer.push(file.buffer);return {name:file.name,buffer:file.buffer};});
  emit({type:'result',id,stdout:result.stdout,stderr:result.stderr,result:result.result,files:payloadFiles,packages:result.packages},transfer);
 }catch(error){emit({type:'error',id,error:String(error&&error.message||error).slice(0,10000)});}
});
