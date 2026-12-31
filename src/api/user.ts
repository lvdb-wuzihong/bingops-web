import type { AxiosRequestConfig } from 'axios'
import request from '../utils/request'
import type { IPaginatedData } from '../types/common'
import type { IUser, IUserCreate, IUserUpdate, IUserRoleAssign } from '../types/user'

// 查询用户列表
export function getUserList(params?: { page?: number; page_size?: number; keyword?: string }) {
  return request.get<IPaginatedData<IUser>>('/api/v1/users', { params })
}

// 拉取全量用户（分页累加；后端 page_size 上限 100，上限 5 页 = 500 人）
// 供审批人选择器等下拉场景使用
export async function getAllUsers(): Promise<IUser[]> {
  const first = await getUserList({ page: 1, page_size: 100 })
  const all = [...first.data.items]
  for (let p = 2; all.length < first.data.pagination.total && p <= 5; p++) {
    const res = await getUserList({ page: p, page_size: 100 })
    all.push(...res.data.items)
  }
  return all
}

// 获取用户详情
export function getUserDetail(userId: number) {
  return request.get<IUser>(`/api/v1/users/${userId}`)
}

// 创建用户
export function createUser(data: IUserCreate) {
  return request.post<IUser>('/api/v1/users', data)
}

// 更新用户
export function updateUser(userId: number, data: IUserUpdate) {
  return request.put<IUser>(`/api/v1/users/${userId}`, data)
}

// 删除用户（config 供调用方传 silentError 等选项）
export function deleteUser(userId: number, config?: AxiosRequestConfig) {
  return request.delete<null>(`/api/v1/users/${userId}`, config)
}

// 为用户分配角色
export function assignUserRoles(userId: number, data: IUserRoleAssign) {
  return request.put<null>(`/api/v1/users/${userId}/roles`, data)
}
