import { type AddressDto, type AddressInput } from '@ajeita/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';

const KEY = ['me', 'addresses'] as const;

export function useAddresses() {
  const api = useApi();
  return useQuery({ queryKey: KEY, queryFn: () => api.get<AddressDto[]>('/me/addresses') });
}

export function useDefaultAddress(): AddressDto | null {
  const { data } = useAddresses();
  return data?.find((a) => a.isDefault) ?? data?.[0] ?? null;
}

export function useCreateAddress() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AddressInput) => api.post<AddressDto>('/me/addresses', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useSetDefaultAddress() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch<AddressDto>(`/me/addresses/${id}`, { isDefault: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteAddress() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/me/addresses/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
