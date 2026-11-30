import api from './client';
import type { ApiResponse, LoginResponse, TokenPair, User } from '../types';

export const authApi = {
  async login(email: string, password: string): Promise<LoginResponse> {
    const { data } = await api.post<ApiResponse<LoginResponse>>('/auth/login', {
      email,
      password,
    });
    return data.data!;
  },

  async refresh(refreshToken: string): Promise<{ tokens: TokenPair }> {
    const { data } = await api.post<ApiResponse<{ tokens: TokenPair }>>('/auth/refresh', {
      refresh_token: refreshToken,
    });
    return data.data!;
  },

  async logout(refreshToken: string): Promise<void> {
    await api.post('/auth/logout', { refresh_token: refreshToken });
  },

  /** The server answers 400 with the reason ("current password is incorrect") in `message`. */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await api.post('/auth/change-password', { current_password: currentPassword, new_password: newPassword });
  },

  /** The account as the server has it now. `is_active` is not part of this answer. */
  async me(): Promise<Omit<User, 'is_active'>> {
    const { data } = await api.get<ApiResponse<Omit<User, 'is_active'>>>('/auth/me');
    return data.data!;
  },
};
