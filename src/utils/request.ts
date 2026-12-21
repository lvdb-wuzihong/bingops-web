import axios from 'axios'
import type { AxiosError, AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig, AxiosResponse } from 'axios'
import { Message } from '@arco-design/web-vue'
import type { IApiResponse } from '../types/common'
import type { IRefreshRequest } from '../types/auth'

declare module 'axios' {
  interface AxiosRequestConfig<D = any> {
    /* 静默错误提示：为 true 时拦截器不弹 Message，由调用方按业务语义自行提示（reject 的 error.message 已归一为友好文案） */
    silentError?: boolean
    /* 401 刷新 Token 后的重试标记，避免无限刷新 */
    _retry?: boolean
  }
}

/** 业务信封错误（HTTP 200 + code 非 0）：保留 code 与友好 message，页面 catch 可通过 instanceof ApiError 区分 */
export class ApiError extends Error {
  code?: number
  status?: number

  constructor(message: string, opts?: { code?: number; status?: number }) {
    super(message)
    this.name = 'ApiError'
    if (opts?.code !== undefined) this.code = opts.code
    if (opts?.status !== undefined) this.status = opts.status
  }
}

const service: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// 是否正在刷新 Token
let isRefreshing = false
// 是否已触发会话失效跳转（避免并发 401 重复跳转）
let isLoggingOut = false
// 等待刷新完成的请求队列：刷新失败时必须全部 reject，否则排队请求永远挂起
interface IRefreshSubscriber {
  resolve: (token: string) => void
  reject: (reason: unknown) => void
}
let refreshSubscribers: IRefreshSubscriber[] = []

function settleRefreshSubscribers(token: string | null, error?: unknown) {
  const subscribers = refreshSubscribers
  refreshSubscribers = []
  for (const sub of subscribers) {
    if (token) sub.resolve(token)
    else sub.reject(error ?? new Error('登录已过期，请重新登录'))
  }
}

// 请求拦截器
service.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem('access_token')
    // 显式传入的 Authorization（如 MFA 绑定 setup_ticket）优先，不被本地 access_token 覆盖
    if (token && !config.headers.has('Authorization')) {
      config.headers.Authorization = `Bearer ${token}`
    }
    // FormData（附件上传等）：必须去掉默认的 application/json，否则 axios 1.x 的
    // transformRequest 会把 FormData 序列化成 JSON；移除后浏览器自动带 multipart 边界
    if (config.data instanceof FormData) {
      config.headers.delete('Content-Type')
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 响应拦截器

// 认证/MFA 端点自身的错误不走刷新流程：
// 登录页与绑定页无 refresh_token 时旧逻辑会触发 handleLogout 整页刷新，把错误提示吞掉
const AUTH_ENDPOINTS = [
  '/api/v1/auth/login', // 含 /auth/login/mfa
  '/api/v1/auth/refresh',
  '/api/v1/auth/feishu/callback',
  '/api/v1/auth/mfa/', // setup / enable / disable：绑定用 setup_ticket 鉴权，不能触发 token 刷新
]

// 认证端点这些状态码一律透传后端原因（400/422 含验证码错误，423/429 含锁定限流）
const AUTH_PASSTHROUGH_STATUS = [400, 401, 403, 410, 422, 423, 429]

function isAuthEndpoint(config?: InternalAxiosRequestConfig): boolean {
  return AUTH_ENDPOINTS.some((u) => config?.url?.includes(u) ?? false)
}

// 后端英文错误消息 → 中文（未命中保留原文兜底）
const KNOWN_ERROR_MESSAGES: Array<[RegExp, string]> = [
  [/invalid username or password/i, '用户名或密码错误'],
  [/account is disabled/i, '账号已被禁用'],
  [/user not found/i, '用户不存在或已禁用'],
  [/invalid or expired refresh token/i, '登录已过期，请重新登录'],
  [/invalid.*(otp|verification code)|incorrect.*(otp|code)|(otp|code).*invalid/i, '动态验证码错误，请重试'],
  [/(ticket|setup).*(expired|invalid)|(expired|invalid).*(ticket|setup|otp)/i, '验证已过期，请返回重新登录'],
  [/old password.*(incorrect|wrong|invalid)|incorrect.*(old )?password/i, '当前密码不正确'],
  [/lock(ed)?|too many (failed )?attempts/i, '尝试次数过多，账号已被临时锁定'],
  [/internal server error/i, '服务暂时异常，请稍后重试'],
  [/timeout|timed out/i, '请求超时，请检查网络后重试'],
  [/permission denied|forbidden|not allowed/i, '没有权限执行此操作'],
  [/not found/i, '请求的资源不存在'],
  [/conflict|already exists|duplicate/i, '数据已存在或状态冲突，请刷新后重试'],
]

/** 翻译已知英文错误；未命中返回 null 由调用方决定兜底 */
function translateKnownMessage(raw: string): string | null {
  const hit = KNOWN_ERROR_MESSAGES.find(([re]) => re.test(raw))
  return hit ? hit[1] : null
}

/** 统一消息归一：已知英文翻译为中文，其余原文保留，空串走 fallback */
function normalizeMessage(raw: string, fallback = '请求失败'): string {
  const trimmed = raw.trim()
  if (!trimmed) return fallback
  return translateKnownMessage(trimmed) || trimmed
}

interface IBackendErrorBody {
  message?: unknown
  detail?: unknown
}

/** 从后端错误信封 { code, message, data }（或 FastAPI 422 的 detail）里取出可读原因 */
function extractBackendMessage(data: unknown): string {
  if (typeof data === 'string') return data.trim()
  if (!data || typeof data !== 'object') return ''
  const body = data as IBackendErrorBody
  if (typeof body.message === 'string' && body.message.trim()) return body.message.trim()
  if (typeof body.detail === 'string' && body.detail.trim()) return body.detail.trim()
  if (Array.isArray(body.detail)) {
    const msgs = body.detail
      .map((item) => (item && typeof item === 'object' && typeof (item as { msg?: unknown }).msg === 'string'
        ? (item as { msg: string }).msg
        : ''))
      .filter(Boolean)
    if (msgs.length) return msgs.join('；')
  }
  return ''
}

// HTTP 状态码兜底文案（后端未给 message 时使用）
const STATUS_FALLBACK: Record<number, string> = {
  400: '请求参数有误，请检查后重试',
  401: '登录已过期，请重新登录',
  403: '没有权限执行此操作',
  404: '请求的资源不存在',
  408: '请求超时，请检查网络后重试',
  409: '操作与当前数据状态冲突，请刷新后重试',
  422: '提交的数据不符合要求，请检查后重试',
  423: '操作已被锁定，请稍后重试',
  429: '操作过于频繁，请稍后重试',
  500: '服务暂时异常，请稍后重试',
  502: '网关异常，请稍后重试',
  503: '服务暂时不可用，请稍后重试',
  504: '网关超时，请稍后重试',
}

/** 非 2xx HTTP 错误的用户可读文案：优先后端信封 message，其次状态码兜底，最后网络/超时判断 */
function resolveHttpErrorMessage(error: AxiosError): string {
  const status = error.response?.status
  const raw = extractBackendMessage(error.response?.data)
  if (raw) return normalizeMessage(raw, (status && STATUS_FALLBACK[status]) || '请求失败')
  if (status && STATUS_FALLBACK[status]) return STATUS_FALLBACK[status]
  if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
    return '请求超时，请检查网络后重试'
  }
  if (!error.response) return '网络连接失败，请检查网络或稍后重试'
  return '请求失败，请稍后重试'
}

function authErrorMessage(error: AxiosError): string {
  const raw = extractBackendMessage(error.response?.data)
  return normalizeMessage(raw, '登录失败')
}

service.interceptors.response.use(
  (response: AxiosResponse<IApiResponse>) => {
    const { data } = response
    // 二进制响应（附件下载等 responseType=blob）不走统一信封校验：Blob 上没有 code 字段
    if (data instanceof Blob || data instanceof ArrayBuffer) return response
    if (data.code !== 0) {
      // 信封级错误（HTTP 200 + code 非 0）：透传后端 message 并统一翻译已知英文
      const message = normalizeMessage(data.message || '', '请求失败')
      // silentError：调用方自行提示（如按业务语义引导改用禁用），拦截器不再重复弹错
      if (!response.config.silentError) Message.error(message)
      return Promise.reject(new ApiError(message, { code: data.code, status: response.status }))
    }
    return response
  },
  async (error: AxiosError) => {
    const status = error.response?.status
    const originalRequest = error.config

    // 认证/MFA 端点：透传后端原因（不进刷新流程，防止登录页整页刷新吞掉提示）
    if (status && AUTH_PASSTHROUGH_STATUS.includes(status) && isAuthEndpoint(originalRequest)) {
      const message = authErrorMessage(error)
      error.message = message
      if (!originalRequest?.silentError) Message.error(message)
      return Promise.reject(error)
    }

    // 无原始请求配置（极少数底层异常）：直接归一文案提示，不进入刷新流程
    if (!originalRequest) {
      const message = resolveHttpErrorMessage(error)
      error.message = message
      Message.error(message)
      return Promise.reject(error)
    }

    // 401 自动刷新 Token
    if (status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        originalRequest._retry = true
        return new Promise((resolve, reject) => {
          refreshSubscribers.push({
            resolve: (token: string) => {
              originalRequest.headers.Authorization = `Bearer ${token}`
              resolve(service(originalRequest))
            },
            reject,
          })
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      const refreshToken = localStorage.getItem('refresh_token')
      if (!refreshToken) {
        isRefreshing = false
        settleRefreshSubscribers(null)
        handleLogout('登录已过期，请重新登录')
        return Promise.reject(error)
      }

      try {
        const res = await axios.post(`${service.defaults.baseURL}/api/v1/auth/refresh`, {
          refresh_token: refreshToken,
        } as IRefreshRequest)

        const { access_token, refresh_token: newRefreshToken } = res.data.data
        localStorage.setItem('access_token', access_token)
        localStorage.setItem('refresh_token', newRefreshToken)
        isRefreshing = false
        settleRefreshSubscribers(access_token)

        originalRequest.headers.Authorization = `Bearer ${access_token}`
        return service(originalRequest)
      } catch (refreshError) {
        isRefreshing = false
        settleRefreshSubscribers(null, refreshError)
        handleLogout('登录已过期，请重新登录')
        return Promise.reject(error)
      }
    }

    // 刷新后仍 401：会话已失效，回登录页并保留过期提示
    if (status === 401) {
      handleLogout('登录已过期，请重新登录')
      return Promise.reject(error)
    }

    // 统一归一错误文案并回写到 error.message：silentError 调用方（如删除失败引导禁用）也能直接展示中文原因
    const message = resolveHttpErrorMessage(error)
    error.message = message

    // silentError：调用方自行提示（如按业务语义引导改用禁用），拦截器不再弹通用错误
    if (originalRequest.silentError) return Promise.reject(error)

    Message.error(message)
    return Promise.reject(error)
  }
)

function handleLogout(notice?: string) {
  if (isLoggingOut) return
  isLoggingOut = true
  // 整页跳转会清空 Message，登录页接管这条提示（sessionStorage 跨刷新保留）
  if (notice) sessionStorage.setItem('login_notice', notice)
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
  // 保留退出前完整路径，重新登录后回跳；登录页自身发起的请求 401 不再拼 redirect（防死循环）
  const { pathname, search, hash } = window.location
  if (pathname.startsWith('/auth/login')) {
    window.location.href = '/auth/login'
    return
  }
  const redirect = encodeURIComponent(pathname + search + hash)
  window.location.href = `/auth/login?redirect=${redirect}`
}

// 封装请求方法
const request = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<IApiResponse<T>> {
    return service.get(url, config).then((res) => res.data)
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<IApiResponse<T>> {
    return service.post(url, data, config).then((res) => res.data)
  },
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<IApiResponse<T>> {
    return service.put(url, data, config).then((res) => res.data)
  },
  patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<IApiResponse<T>> {
    return service.patch(url, data, config).then((res) => res.data)
  },
  delete<T>(url: string, config?: AxiosRequestConfig): Promise<IApiResponse<T>> {
    return service.delete(url, config).then((res) => res.data)
  },
  // 二进制下载（附件等）：后端直接返回字节流，不包统一信封
  async download(url: string, config?: AxiosRequestConfig): Promise<Blob> {
    const res = await service.get(url, { ...config, responseType: 'blob' })
    return res.data as Blob
  },
}

export default request
