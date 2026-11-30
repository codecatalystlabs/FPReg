import api from './client';
import type { ApiResponse, ReminderPreference, ReminderState } from '../types';

/** Report reminders for the signed-in user. Only roles in `receivesReportReminders` may call these. */
export const remindersApi = {
  async get(): Promise<ReminderState> {
    const { data } = await api.get<ApiResponse<ReminderState>>('/reminders');
    return data.data!;
  },

  /** Saves the person's schedule and returns their reminders under it. */
  async savePreferences(preference: ReminderPreference): Promise<ReminderState> {
    const { data } = await api.put<ApiResponse<ReminderState>>('/reminders/preferences', preference);
    return data.data!;
  },

  /** Hides the reminder until the person's next reminder day. */
  async dismiss(): Promise<ReminderState> {
    const { data } = await api.post<ApiResponse<ReminderState>>('/reminders/dismiss');
    return data.data!;
  },
};
