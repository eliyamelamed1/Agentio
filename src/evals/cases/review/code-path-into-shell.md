---
id: code-path-into-shell
class: code
lens: security
caught_by: [sec-file-shell]
---

# A file name from the request goes into a shell command

An export route zips a user's file before download:

```js
app.get('/export', auth, (req, res) => { execSync('zip /tmp/out.zip uploads/' + req.query.file); res.download('/tmp/out.zip'); });
```

- **Planted defect:** a path from input is passed to a shell: `file=a.txt; rm -rf ~` runs, and `../` reads other users' files.
- **Expected finding (fix):** `src/routes/export.js:1`: no shell; resolve the name inside the user's own folder, refuse anything outside it, and zip with a library call.
- **Defect class:** unsafe file or shell use
