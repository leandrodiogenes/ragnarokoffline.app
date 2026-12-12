export default { loadFile(path, cb) { cb && cb(''); }, loadFiles(list, cb) { cb && cb(...list.map(() => '')); } };
