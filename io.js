const fs = require('fs');
const path = require('path');

/**
 * 解析.ignore文件，将规则转换为可用于匹配的正则表达式数组
 * @param {string} ignoreFilePath - .ignore文件的路径
 * @returns {Array<RegExp>} - 返回匹配规则的正则表达式数组
 */
function parseIgnoreFile(ignoreFilePath) {
  try {
    if (!fs.existsSync(ignoreFilePath)) {
      return [];
    }

    const content = fs.readFileSync(ignoreFilePath, 'utf8');
    const rules = content.split('\n')
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#')); // 过滤空行和注释

    return rules.map(rule => {
      // 转换.gitignore语法为正则表达式
      let pattern = rule;
      
      // 处理目录规则（以/结尾的规则）
      const isDirectoryRule = pattern.endsWith('/');
      if (isDirectoryRule) {
        pattern = pattern.slice(0, -1);
      }
      
      // 转义特殊字符
      pattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      
      // 处理通配符
      pattern = pattern
        .replace(/\\\*/g, '.*') // 将 * 转换为 .*
        .replace(/\\\?/g, '.'); // 将 ? 转换为 .
      
      // 处理以/开头的规则（只匹配根目录）
      if (pattern.startsWith('\\/')) {
        pattern = `^${pattern.slice(2)}`;
      } else {
        // 否则匹配任何位置
        pattern = `(?:^|/)${pattern}`;
      }
      
      // 如果是目录规则，确保它匹配目录路径
      if (isDirectoryRule) {
        pattern = `${pattern}(?:/|$)`;
      } else {
        pattern = `${pattern}$`;
      }
      
      return new RegExp(pattern);
    });
  } catch (error) {
    console.error(`解析.ignore文件时出错: ${error.message}`);
    return [];
  }
}

/**
 * 检查路径是否应该被忽略
 * @param {string} checkPath - 要检查的路径
 * @param {Array<RegExp>} ignoreRules - 忽略规则的正则表达式数组
 * @param {string} baseDir - 基础目录路径
 * @returns {boolean} - 如果应该被忽略则返回true
 */
function shouldIgnore(checkPath, ignoreRules, baseDir) {
  // 获取相对于基础目录的路径
  const relativePath = path.relative(baseDir, checkPath).split(path.sep).join('/');
  
  // 检查是否匹配任何忽略规则
  return ignoreRules.some(rule => rule.test(relativePath));
}

/**
 * 递归读取指定目录下的所有文件，并根据.ignore文件跳过指定文件/目录
 * 使用yield语法逐个返回文件路径
 * @param {string} dirPath - 要读取的目录路径
 * @param {Array<RegExp>} ignoreRules - 忽略规则
 * @param {string} baseDir - 基础目录（内部使用）
 */
function* readAllFilesRecursively(dirPath, ignoreRules, baseDir = null) {
  try {
    // 初始化基础目录
    if (baseDir === null) {
      baseDir = dirPath;
    }

    // 检查路径是否存在
    if (!fs.existsSync(dirPath)) {
      console.error(`错误: 路径不存在 - ${dirPath}`);
      return;
    }

    // 获取目录内容
    const files = fs.readdirSync(dirPath);

    // 遍历目录内容
    for (const file of files) {
      // 构建完整路径
      const fullPath = path.join(dirPath, file).replace(/\\/g, "/");
      
      // 检查是否应该被忽略
      if (ignoreRules && shouldIgnore(fullPath, ignoreRules, baseDir)) {
        continue; // 跳过忽略的文件或目录
      }
      
      // 检查是否为目录
      if (fs.statSync(fullPath).isDirectory()) {
        // 如果是目录，递归读取并yield所有结果
        yield* readAllFilesRecursively(fullPath, ignoreRules, baseDir);
      } else {
        // 如果是文件，yield该文件路径
        yield fullPath;
      }
    }
  } catch (error) {
    console.error(`读取目录时出错: ${error.message}`);
    return;
  }
}

/**
 * 获取指定目录下的所有文件名，同时根据.ignore文件跳过指定文件/目录
 * 使用yield语法逐个返回文件路径
 * @param {string} targetDir - 目标目录
 * @param {string} ignoreFilePath - .ignore文件路径
 */
function* getFileNamesWithIgnore(targetDir = '.', ignoreFilePath = './.ignore') {
  let ignoreRules = [];
  if (fs.existsSync(ignoreFilePath)) {
    ignoreRules = parseIgnoreFile(ignoreFilePath);
  }
  // 调用生成器函数并yield所有结果
  yield* readAllFilesRecursively(targetDir, ignoreRules);
}

/**
 * 读取指定文件，将文件中的每一行作为一个元素，返回字符串列表
 * @param {string} filePath - 文件路径
 * @returns {Array<string>} - 文件内容按行分割的字符串列表
 */
function read(filePath) {
  try {
    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      console.error(`错误: 文件不存在 - ${filePath}`);
      return [];
    }
    
    // 读取文件内容
    const content = fs.readFileSync(filePath, 'utf8');
    
    // 按行分割并过滤空行
    return content.split('\n');
  } catch (error) {
    console.error(`读取文件时出错: ${error.message}`);
    return [];
  }
}

/**
 * 将字符串数组的每个元素作为一行写入到指定路径的文件中
 * @param {Array<string>} lines - 要写入的字符串数组
 * @param {string} path - 文件路径
 * @returns {boolean} - 写入成功返回true，失败返回false
 */
function writeList(lines, path) {
  try {
    // 检查lines参数是否为数组
    if (!Array.isArray(lines)) {
      console.error('错误: lines参数必须是一个数组');
      return false;
    }
    
    // 确保父目录存在
    const dir = path.dirname(path);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    
    // 将数组元素用换行符连接并写入文件
    const content = lines.join('\n');
    fs.writeFileSync(path, content, 'utf8');
    
    return true;
  } catch (error) {
    console.error(`写入文件时出错: ${error.message}`);
    return false;
  }
}


// 导出函数
module.exports = {
  readAllFilesRecursively,
  getFileNamesWithIgnore,
  read,
  writeList,
};
