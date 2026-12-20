### 基于 andylizi 的 `Clean Cloudflare URL` 增强改版。
等待 Cloudflare 验证完成，自动清除 `__cf_chl_*` 验证参数，防止提前删参导致验证失败。
新增：顶部提示框、日志面板、脚本菜单开关、手动清理，兼容降级。

维护者：浪进_

原版地址：https://greasyfork.org/scripts/425855-Clean-Cloudflare-URL

脚本猫主页：https://scriptcat.org/zh-CN/users/224033

GreasyFork 主页：https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B

Gitbub仓库项目页：https://github.com/langjin-langjin/Clean-Cloudflare-URL-Params---Enhanced-for-Challenge-PageB

### v0.6.0 
- ✨ 提示窗优化：设置浏览器最大  z-index ，增加  pointer-events:none ，尽量避免被页面元素遮挡、提示不显示的问题；加固等待 body 逻辑
​
- ✨ 清理策略升级：保留原有基础延时，新增 120 秒（两分钟）兜底强制清理，应对 CF 重定向、页面加载卡住一直没清理成功的场景
​
- ✨ 增加  hasCleaned  标记：同一页面不会重复执行清理，避免重复修改地址栏
​
- ✨ 定时器管理：页面重新触发时自动清除旧定时器，防止多任务冲突
​
- ✨ 元信息同步更新，说明文字补充兜底清理描述
  
### v0.5.0 
- 基础增强改版：增加顶部运行提示、可视化日志面板、脚本菜单 
- 支持开关自动清理、手动触发清理、日志面板显示切换 
- 延时等待 CF 验证完成后再清理参数，解决提前删参验证失败
