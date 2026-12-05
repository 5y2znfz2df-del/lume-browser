// Edge 加载项商店兼容脚本（运行在页面主世界，document_start）。
//
// 微软商店页会读取 navigator.userAgent / navigator.userAgentData 判断访问者
// 是否为 Microsoft Edge，不是就把“获取”按钮置灰并显示“与你的浏览器不兼容”。
// Lume 内核里已经放开了 webstorePrivate 与 Edge CRX 安装流程，所以这里只在
// “edge.microsoft.com / microsoftedge.microsoft.com”这两个商店域名下，把页面
// 可见的浏览器身份声称为 Edge，让商店原生的安装按钮恢复正常。
// 注意：仅对 Edge 商店生效，不会影响其它网站的 UA。

(() => {
  const EDGE_MAJOR = '161';
  const EDGE_UA =
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ` +
      `(KHTML, like Gecko) Chrome/${EDGE_MAJOR}.0.0.0 Safari/537.36 ` +
      `Edg/${EDGE_MAJOR}.0.0.0`;

  const BRANDS = [
    { brand: 'Microsoft Edge', version: EDGE_MAJOR },
    { brand: 'Chromium', version: EDGE_MAJOR },
    { brand: 'Not_A Brand', version: '24' },
  ];
  const FULL_VERSION_LIST = [
    { brand: 'Microsoft Edge', version: `${EDGE_MAJOR}.0.0.0` },
    { brand: 'Chromium', version: `${EDGE_MAJOR}.0.0.0` },
    { brand: 'Not_A Brand', version: '24.0.0.0' },
  ];

  // 只改原型上的 getter，避免在实例上留下可被检测的 own property。
  function overrideGetter(proto, name, value) {
    if (!proto) return;
    const desc = Object.getOwnPropertyDescriptor(proto, name);
    if (desc && !desc.configurable) return;
    try {
      Object.defineProperty(proto, name, {
        get() { return value; },
        configurable: true,
        enumerable: desc ? desc.enumerable : true,
      });
    } catch (e) {
      // 某些版本可能禁止改写，忽略即可。
    }
  }

  overrideGetter(Navigator.prototype, 'userAgent', EDGE_UA);
  overrideGetter(Navigator.prototype, 'appVersion',
      EDGE_UA.replace(/^Mozilla\//, ''));

  const uaDataProto = self.NavigatorUAData && NavigatorUAData.prototype;
  if (uaDataProto) {
    overrideGetter(uaDataProto, 'brands', BRANDS);
    const originalGetHighEntropyValues = uaDataProto.getHighEntropyValues;
    if (typeof originalGetHighEntropyValues === 'function') {
      uaDataProto.getHighEntropyValues = function(hints) {
        return originalGetHighEntropyValues.call(this, hints).then((values) => {
          Object.assign(values, {
            brands: BRANDS,
            fullVersionList: FULL_VERSION_LIST,
            uaFullVersion: `${EDGE_MAJOR}.0.0.0`,
          });
          return values;
        });
      };
    }
  }
})();
