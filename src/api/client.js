import axios from 'axios'

// 开发期走 Vite 代理（见 vite.config.js），baseURL 用相对路径
// 生产期把 VITE_API_BASE 配成 https://api.xxx.com/api/v1
const client = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api/v1',
  timeout: 10000
})

client.interceptors.response.use(
  // 只把 data 交出去，业务层不用每次写 res.data
  (response) => response.data,
  (error) => {
    const detail = error.response?.data?.detail
    const message =
      typeof detail === 'string'
        ? detail
        : error.code === 'ECONNABORTED'
          ? '请求超时'
          : '网络异常，请确认后端已启动'
    return Promise.reject(new Error(message))
  }
)

export default client