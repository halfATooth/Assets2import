const { assert } = require("assert");
const { getFileNamesWithIgnore, read, writeList } = require("./io");

function trimImports(str) {
  return str.replace(/[;]$/g, '').replace(/^["']|["']$/g, '');
}

function trimAssetsPath(str) {
  return trimImports(str).replace(/^@\/?/g, '')
}

function getRealPathFromAssets(str) {
  return res.replace(/^["']|["']$/g, '').replace('assets://', '@assets/')
}

function camelCase(str) {
  // 匹配 "-" 或 "_" 及其后面的一个字符，将后面的字符转为大写
  return str.replace(/[-_](.)/g, (match, char) => char.toUpperCase());
}


function getNameFromPath(path) {
  const parts = path.split('/')
  const filename = parts[parts.length - 1]
  const dotIndex = filename.indexOf('.')
  assert.ok(dotIndex !== -1)
  const raw = filename.slice(0, dotIndex)
  return `${camelCase(raw)}Icon`
}

function processFile(lines) {
  let importInsertPos = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]
    if (line.startsWith('import')) {
      importInsertPos = i + 1
    }
  }
  const importCodes = lines.slice(0, importInsertPos).filter((s) => {
    if (s.startsWith('import')) {
      const keywords = s.split(' ')
      const fromPath = trimImports(keywords[keywords.length - 1])
      const reg = new RegExp('@/?assets/img/.*')
      if (reg.test(fromPath)) {
        return true
      }
    }
    return false
  })
  // [{name, path},...]
  const importRecords = {}
  importCodes.forEach((line) => {
    const keywords = line.trim().split(' ')
    const name = keywords[1]
    const path = trimAssetsPath(keywords[keywords.length - 1])
    importRecords[path] = name
  })
  // 全文搜索assets://
  const invalidImgSrcs = {}
  lines.slice(importInsertPos).forEach((line) => {
    const reg = new RegExp('["\']assets://imgs/.*["\']')
    if (reg.test(line)) {
      const res = reg.exec(line)
      for (let i = 0; i < res.length; i++) {
        invalidImgSrcs[getRealPathFromAssets(res[i])] = true
      }
    }
  })
  // 生成对应的变量名
  const imported = {}
  Object.keys(invalidImgSrcs).forEach((k) => {
    const path = trimAssetsPath(k)
    if (importRecords[path]) {
      // 已经import过了，使用原来的名字
      imported[k] = true
      invalidImgSrcs[k] = importRecords[path]
    } else {
      const name = getNameFromPath(path)
      if (name) {
        invalidImgSrcs[k] = name
      }
    }
  })
  // 把assets://.*替换为变量
  const newLines = lines.map((line) => {
    let res = line
    Object.keys(invalidImgSrcs).forEach((k) => {
      const ori = k.replace('@assets/', 'assets://')
      res = res.replace(`'${ori}'`, `{${invalidImgSrcs[k]}}`).replace(`"${ori}"`, `{${invalidImgSrcs[k]}}`)
    })
    return res
  })
  // 生成新的import语句
  const importLines = Object.keys(invalidImgSrcs).map((k) => {
    if (imported[k]) {
      return undefined
    }
    return `import ${invalidImgSrcs[k]} from '${k}'`
  }).filter(Boolean)
  // 合成新文件
  const res = newLines.slice(0, importInsertPos).concat(importLines, newLines.slice(importInsertPos))
  return res
}


if (require.main === module) {
  // 获取命令行参数中的目录路径，默认为当前目录
  const targetDir = process.argv[2] || '.';
  const ignoreFilePath = './.ignore';
  
  for (const file of getFileNamesWithIgnore(targetDir, ignoreFilePath)) {
    const lines = read(file)
    const newLines = processFile(lines)
    if (writeList(newLines, file)) {
      console.log(file)
    }
  }
}