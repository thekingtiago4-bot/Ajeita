import {
  type AvailabilityInput,
  type AvailabilitySlotDto,
  type KycDocumentKind,
  type ProProfileDto,
  type ProProfileUpdate,
  type ServicePackageDto,
  type ServicePackageInput,
} from '@ajeita/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';
import { useApi } from '@/features/auth/AuthProvider';
import { ApiError } from '@/lib/api-client';

const PROFILE = ['pro', 'profile'] as const;

/** null = the user never started the professional sign-up. */
export function useProProfile() {
  const api = useApi();
  return useQuery({
    queryKey: PROFILE,
    // Review status changes server-side (approval); always revalidate when a screen mounts.
    staleTime: 0,
    queryFn: async () => {
      try {
        return await api.get<ProProfileDto>('/pro/profile');
      } catch (e) {
        if (e instanceof ApiError && e.code === 'PRO_PROFILE_NOT_FOUND') return null;
        throw e;
      }
    },
  });
}

function useProfileMutation<TVars>(fn: (vars: TVars) => Promise<ProProfileDto>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: (data) => qc.setQueryData(PROFILE, data) });
}

export function useStartPro() {
  const api = useApi();
  return useProfileMutation(() => api.post<ProProfileDto>('/pro/profile'));
}

export function useUpdatePro() {
  const api = useApi();
  return useProfileMutation((input: ProProfileUpdate) =>
    api.patch<ProProfileDto>('/pro/profile', input),
  );
}

export function useSubmitPro() {
  const api = useApi();
  return useProfileMutation(() => api.post<ProProfileDto>('/pro/profile/submit'));
}

const KIND_PATH: Record<KycDocumentKind, string> = {
  DOCUMENT: 'document',
  SELFIE: 'selfie',
  BACKGROUND_CHECK: 'background-check',
};

export function useUploadDocument() {
  const api = useApi();
  return useProfileMutation(
    async ({
      kind,
      uri,
      mimeType,
    }: {
      kind: KycDocumentKind;
      uri: string;
      mimeType?: string | null;
    }) => {
      const form = new FormData();
      const type = mimeType ?? 'image/jpeg';
      const name = `${KIND_PATH[kind]}.${type === 'application/pdf' ? 'pdf' : 'jpg'}`;
      if (Platform.OS === 'web') {
        form.append('file', await (await fetch(uri)).blob(), name);
      } else {
        // React Native's FormData accepts { uri, name, type } file descriptors.
        form.append('file', { uri, name, type } as unknown as Blob);
      }
      return api.upload<ProProfileDto>(`/pro/documents/${KIND_PATH[kind]}`, form);
    },
  );
}

export function useAvailability() {
  const api = useApi();
  return useQuery({
    queryKey: ['pro', 'availability'],
    queryFn: () => api.get<AvailabilitySlotDto[]>('/pro/availability'),
  });
}

export function useSaveAvailability() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AvailabilityInput) =>
      api.put<AvailabilitySlotDto[]>('/pro/availability', input),
    onSuccess: (data) => qc.setQueryData(['pro', 'availability'], data),
  });
}

export function usePackages() {
  const api = useApi();
  return useQuery({
    queryKey: ['pro', 'packages'],
    queryFn: () => api.get<ServicePackageDto[]>('/pro/packages'),
  });
}

export function useCreatePackage() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ServicePackageInput) => api.post<ServicePackageDto>('/pro/packages', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pro', 'packages'] }),
  });
}

export function useDeletePackage() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/pro/packages/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pro', 'packages'] }),
  });
}
