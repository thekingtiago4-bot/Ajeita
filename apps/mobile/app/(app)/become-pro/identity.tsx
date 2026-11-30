import {
  ageOn,
  brDateToIso,
  formatCpfInput,
  formatDateInput,
  isoToBrDate,
  isValidCpf,
  MIN_PRO_AGE,
  type ProProfileUpdate,
} from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { StepScreen } from '@/features/pro/StepScreen';
import { useProProfile, useUpdatePro } from '@/features/pro/usePro';
import { TextField } from '@/ui';

export default function IdentityStep() {
  const { data: profile } = useProProfile();
  const update = useUpdatePro();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [cpf, setCpf] = useState('');
  const [birth, setBirth] = useState(profile?.birthDate ? isoToBrDate(profile.birthDate) : '');
  const [bio, setBio] = useState(profile?.bio ?? '');

  const cpfDigits = cpf.replace(/\D/g, '');
  const cpfError = cpfDigits.length === 11 && !isValidCpf(cpfDigits) ? 'CPF inválido.' : null;
  const iso = brDateToIso(birth);
  const birthError =
    birth.length === 10 && !iso
      ? 'Data inválida.'
      : iso && ageOn(iso) < MIN_PRO_AGE
        ? `É preciso ter ${MIN_PRO_AGE} anos ou mais.`
        : null;
  const hasCpf = !!profile?.cpfLast4;
  const cpfOk = cpfDigits.length === 0 ? hasCpf : cpfDigits.length === 11 && !cpfError;
  const canSave = displayName.trim().length >= 2 && cpfOk && !!iso && !birthError;

  const save = () => {
    const input: ProProfileUpdate = {
      displayName: displayName.trim(),
      birthDate: iso ?? undefined,
      bio: bio.trim() || null,
    };
    if (cpfDigits) input.cpf = cpfDigits;
    update.mutate(input, { onSuccess: () => router.back() });
  };

  return (
    <StepScreen
      step="Etapa 1 de 4"
      title="Seus dados"
      subtitle="Usamos para verificar sua identidade. O CPF fica criptografado e não aparece para clientes."
      canSave={canSave}
      saving={update.isPending}
      error={update.error}
      onSave={save}
    >
      <TextField
        label="Nome profissional"
        value={displayName}
        onChangeText={setDisplayName}
        hint="Como os clientes vão ver você."
        maxLength={60}
        autoCapitalize="words"
      />
      <TextField
        label="CPF"
        value={cpf}
        onChangeText={(v) => setCpf(formatCpfInput(v))}
        keyboardType="number-pad"
        placeholder={hasCpf ? `Já informado (final ${profile?.cpfLast4})` : '000.000.000-00'}
        error={cpfError}
      />
      <TextField
        label="Data de nascimento"
        value={birth}
        onChangeText={(v) => setBirth(formatDateInput(v))}
        keyboardType="number-pad"
        placeholder="DD/MM/AAAA"
        error={birthError}
      />
      <TextField
        label="Sobre você (opcional)"
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={600}
        placeholder="Conte sua experiência, o que você faz melhor e como trabalha."
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />
    </StepScreen>
  );
}
