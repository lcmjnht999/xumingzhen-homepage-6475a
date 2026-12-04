/* 数字分身前端配置
   ------------------------------------------------------------
   endpoint 留空 = 请求同源 /api/chat（本地 node server 或同域部署）。
   如果后端部署在别的域名（例如阿里云函数计算），在这里填完整地址：
     endpoint: "https://your-fc-url.cn-shenzhen.fcapp.run"
   注意：线上页面是 HTTPS，后端也必须是 HTTPS，否则浏览器会拦截。
   ------------------------------------------------------------ */
window.TWIN_CONFIG = {
  endpoint: "",

  /* 最多把最近多少轮对话带给模型（1 轮 = 用户 + 分身） */
  maxRounds: 8,

  /* 单次请求超时（毫秒） */
  requestTimeoutMs: 45000,

  /* 离线摘要模式使用的资料文件 */
  knowledgeUrl: "twin/knowledge.json"
};
