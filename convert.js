#!/usr/bin/env node

const path = require('path');
const psd2fgui = require("./lib.js");

/**
 * 现代化的参数解析与运行逻辑
 */
async function run(argv) {
    if (argv.length === 0) {
        console.info(`
用法: node convert <psdFile> [outputDir] [options]
选项:
  --nopack       不打图集
  --ignore-font  忽略字体处理
  #buildId       指定固定的 Build ID
        `);
        process.exit(0);
    }

    const psdFile = argv[0];
    let outputFile = null;
    let option = 0;
    let buildId = null;

    // 参数循环解析
    for (let i = 1; i < argv.length; i++) {
        const arg = argv[i];
        if (arg.startsWith('--')) {
            switch (arg.slice(2)) {
                case 'nopack':
                    option |= psd2fgui.constants.NO_PACK;
                    break;
                case 'ignore-font':
                    option |= psd2fgui.constants.IGNORE_FONT;
                    break;
                default:
                    console.warn(`⚠️ 未知选项: ${arg}`);
            }
        } else if (arg.startsWith('#')) {
            buildId = arg.slice(1);
        } else {
            // 第一个不是以 -- 或 # 开头的参数被视为输出目录
            if (!outputFile) {
                outputFile = arg;
            }
        }
    }

    // 如果用户没传输出目录，默认在 PSD 同级生成
    if (!outputFile) {
        const pathInfo = path.parse(psdFile);
        outputFile = path.join(pathInfo.dir, pathInfo.name);
    }

    try {
        console.log(`🚀 正在转换: ${path.basename(psdFile)}...`);
        
        // 调用我们重构后的异步 convert 函数
        const resultId = await psd2fgui.convert(
            path.resolve(psdFile), 
            path.resolve(outputFile), 
            option, 
            buildId
        );
        
        console.log('✅ 转换成功!');
        console.log(`📦 Build ID: ${resultId}`);
        console.log(`📂 输出目录: ${path.resolve(outputFile)}`);
    } catch (err) {
        console.error('❌ 转换失败:');
        console.error(err);
        process.exit(1);
    }
}

// 启动执行
run(process.argv.slice(2));