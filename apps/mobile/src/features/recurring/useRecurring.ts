import { type CreateRecurringPlanInput, type RecurringPlanDto } from '@ajeita/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';

export const recurringKeys = {
  list: (as: 'client' | 'pro') => ['recurring-list', as] as const,
  plan: (id: string) => ['recurring', id] as const,
};

export function useRecurringPlans(as: 'client' | 'pro', enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: recurringKeys.list(as),
    queryFn: () => api.get<RecurringPlanDto[]>(`/recurring-plans?as=${as}`),
    enabled,
  });
}

export function useRecurringPlan(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: recurringKeys.plan(id),
    queryFn: () => api.get<RecurringPlanDto>(`/recurring-plans/${id}`),
    enabled: id.length > 0,
  });
}

export function useCreateRecurringPlan() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRecurringPlanInput) =>
      api.post<RecurringPlanDto>('/recurring-plans', input),
    onSuccess: (p) => {
      qc.setQueryData(recurringKeys.plan(p.id), p);
      void qc.invalidateQueries({ queryKey: ['recurring-list'] });
      void qc.invalidateQueries({ queryKey: ['bookings'] });
      void qc.invalidateQueries({ queryKey: ['booking'] });
    },
  });
}

export type PlanCommand =
  { kind: 'pause' | 'resume' | 'cancel' | 'end' } | { kind: 'skip' | 'decline'; start: string };

export function usePlanCommand(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: PlanCommand) =>
      api.post<RecurringPlanDto>(
        `/recurring-plans/${id}/${c.kind}`,
        'start' in c ? { start: c.start } : undefined,
      ),
    onSuccess: (p) => {
      qc.setQueryData(recurringKeys.plan(id), p);
      void qc.invalidateQueries({ queryKey: ['recurring-list'] });
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}
