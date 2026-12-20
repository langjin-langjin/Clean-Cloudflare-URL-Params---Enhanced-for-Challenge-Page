### 基于 andylizi 的 `Clean Cloudflare URL` 增强改版。

等待 Cloudflare 验证完成，自动清除 `__cf_chl_*` 验证参数，防止提前删参导致验证失败。
新增：顶部提示框、日志面板、脚本菜单开关、手动清理，兼容降级。

维护者：浪进_

原版地址：https://greasyfork.org/scripts/425855-Clean-Cloudflare-URL

脚本猫主页：https://scriptcat.org/zh-CN/users/224033

GreasyFork 主页：https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B

### v0.5.0
 - 基础增强改版：增加顶部运行提示、可视化日志面板、脚本菜单
 - 支持开关自动清理、手动触发清理、日志面板显示切换
 - 延时等待 CF 验证完成后再清理参数，解决提前删参验证失败
