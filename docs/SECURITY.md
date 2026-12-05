# 密钥与本地存储

## 1. 结论先行

- API Key 只保存在本机扩展页的 `localStorage`，键名 `lume.credentials.v1`。
- 不经过 Lume 的任何服务器；项目没有后端、没有遥测、没有代理。
- **明文存储**。浏览器没有为扩展提供“系统密钥链”级别的通用 API；`localStorage`
  与浏览器配置文件同权限。能读取该配置文件的本机管理员/恶意软件同样能读取 Key。
- 不预置、不内置、不生成任何 Key；首次使用必须由用户填写。
- 公共电脑请使用设置页的“清除全部密钥”，并避免勾选“记住”。

## 2. 数据结构

```json
{
  "version": 1,
  "activeId": "cred_xxx",
  "items": [
    {
      "id": "cred_xxx",
      "providerId": "deepseek",
      "label": "个人-DeepSeek",
      "apiKey": "sk-...",
      "baseUrl": "https://api.deepseek.com",
      "model": "deepseek-chat",
      "createdAt": 1760000000000
    }
  ]
}
```

- 同一 `providerId` 可保存多条，便于“工作/个人”“国内/国际”切换；
- `baseUrl`、`model` 随 credential 保存，切换 Key 时自动切换模型；
- 排序按 `createdAt`，`activeId` 指向当前使用项；
- UI 偏好（当前选中密钥）单独存 `lume.activeCredential.v1`，不含密钥。

## 3. 读取与写入

- 只在 `sidepanel.html` 同源页面读写，`background.js` 不接触 Key；
- 读写封装在 `js/store.js`，所有异常（配额、损坏 JSON、旧版本）都被捕获，
  损坏时回退为空列表并提示用户重新填写，不把异常内容打进控制台；
- 导出 JSON 时二次确认，导出文件包含明文 Key，提示“像保管密码一样保管”；
- 导入时校验结构，拒绝未知字段与超长字符串，避免把恶意 HTML 注入设置页。

## 4. 传输边界

- 请求只发往当前 credential 的 `baseUrl`；
- 默认 `host_permissions` 只包含六家官方域名；
- 用户把 Base URL 改成自定义域名时，设置页会调用
  `chrome.permissions.request({ origins: [origin + "/*"] })`，用户同意后才发请求；
- 不使用 `fetch` 的 `no-cors` 模式（无法读取流式响应），不把 Key 放在 URL query；
- 日志与错误提示对 `Authorization`、`apiKey` 做脱敏，只显示前后各 4 位。

## 5. 威胁模型

| 威胁 | 是否覆盖 | 说明 |
|---|---|---|
| 同机其他用户读取浏览器配置 | 部分 | 依赖 Windows 用户目录 ACL；共享账户无法防御 |
| 恶意扩展读取 localStorage | 否 | 扩展之间默认隔离；若用户安装了高权限恶意扩展，仍可能通过其他途径窃取 |
| 页面 XSS 注入面板 | 低 | 面板不渲染远程 HTML；Markdown 先转义；CSP 禁止内联/远程脚本 |
| 网络中间人 | 依赖 HTTPS | 所有端点必须 HTTPS；不提供“忽略证书错误”开关 |
| 服务商记录请求 | 不可避免 | 请求直连服务商，受其隐私政策约束，UI 中明确提示 |
| 供应链（第三方 JS） | 无 | 不引入 CDN、npm 运行时依赖，全部原生 HTML/CSS/JS |

## 6. 用户操作建议

1. 为每个服务商单独申请 Key，设置最低额度/预算；
2. 不要在公共电脑保存 Key；使用后点击“清除全部密钥”；
3. 定期在服务商控制台轮换 Key；
4. 发现 Key 泄露，立即在服务商侧吊销，而不是只删除本地记录；
5. 不要把 Key 粘贴到网页、截图、Issue 或聊天记录中。

## 7. 未来可选增强（未实现，避免过度设计）

- 使用 Windows DPAPI（`CryptProtectData`）加密后存 `chrome.storage.local`：
  需要 C++/Native Messaging 或扩展 API 支持，当前版本不引入；
- 使用系统凭据管理器：需要额外原生宿主，违背“轻量、无外部程序”；
- 生物识别解锁：同上。

在引入任何加密方案前，先明确“防的是同机用户、恶意软件还是云端泄露”，
否则只是把明文换成一个可被同权限程序解开的密文，收益有限。
