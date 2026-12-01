import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const editor=process.env.COCOS_CREATOR_EXE;
if(!editor)throw Error('COCOS_CREATOR_EXE is not set.');
const configPath=path.join(root,'build-config/wechatgame.json');
const config=JSON.parse(await fs.readFile(configPath,'utf8'));
const output=path.join(root,'build',config.outputName||'wechatgame');
await fs.rm(output,{recursive:true,force:true});
const code=await new Promise((resolve,reject)=>{
  const child=spawn(editor,['--project',root,'--build','configPath='+configPath],{
    cwd:root,stdio:'inherit',env:process.env,windowsHide:false,
  });
  child.once('error',reject);
  child.once('close',(exitCode,signal)=>{
    if(signal)reject(Error('Cocos Creator stopped with '+signal));
    else resolve(exitCode);
  });
});
if(code!==0&&code!==36)throw Error('Cocos Creator returned build exit code '+code+'.');
const exists=async file=>{try{await fs.access(file);return true;}catch{return false;}};
for(const name of ['project.config.json','game.json','game.js']){
  if(!await exists(path.join(output,name)))throw Error('Cocos build did not produce '+name+'.');
}
const projectConfig=JSON.parse(await fs.readFile(path.join(output,'project.config.json'),'utf8'));
if(projectConfig.compileType!=='game')throw Error('Output is not a WeChat Mini Game project.');
if(projectConfig.appid!==config.packages.wechatgame.appid)throw Error('Built AppID does not match the build config.');
const context=path.join(output,'openDataContext');
await fs.mkdir(context,{recursive:true});
await fs.copyFile(path.join(root,'build-templates/wechatgame/openDataContext/index.js'),path.join(context,'index.js'));
const gameConfig=JSON.parse(await fs.readFile(path.join(output,'game.json'),'utf8'));
const files=[];
async function walk(dir){
  for(const entry of await fs.readdir(dir,{withFileTypes:true})){
    const full=path.join(dir,entry.name);
    if(entry.isDirectory())await walk(full);
    else if(entry.isFile())files.push(full);
  }
}
await walk(output);
const totalBytes=(await Promise.all(files.map(file=>fs.stat(file)))).reduce((sum,stat)=>sum+stat.size,0);
if(files.length<10||totalBytes<100000)throw Error('WeChat build output looks incomplete.');
const report={
  version:'0.8.40',creator:'3.8.8',compileType:projectConfig.compileType,
  appid:projectConfig.appid,orientation:gameConfig.deviceOrientation||'portrait',
  turnDurationMs:1200,fileCount:files.length,totalBytes,
  openDataContext:await exists(path.join(context,'index.js')),
  hintMode:'free',rewardedAdUnitId:'',
  importedIntoWechatDevTools:false,
};
await fs.writeFile(path.join(output,'BUILD-REPORT.json'),JSON.stringify(report,null,2)+'\n');
await fs.writeFile(path.join(output,'README-微信开发者工具导入.txt'),
`星图有点乱 · 微信小游戏开发包 0.8.40

导入方式：
1. 解压本 ZIP。
2. 打开微信开发者工具，选择「小游戏」→「导入项目」。
3. 项目目录选择本文件夹（包含 project.config.json 和 game.json）。
4. 本包使用 Cocos Creator 示例 AppID wx6ac3f5090a6b99c5，仅用于本地开发预览；正式提交前请替换为自己的小游戏 AppID。
5. 已包含自定义 openDataContext 好友榜模板。好友关系链、分享及真机音频仍须在微信开发者工具和真机环境验收。

构建信息：Cocos Creator 3.8.8；旋转 1200ms；免费提示模式；广告位 ID 留空。
`);
console.log(JSON.stringify(report,null,2));
