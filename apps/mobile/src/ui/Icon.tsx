import { type IconWeight } from 'phosphor-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { icons, isIconName, type IconName } from './icons';

export interface IconProps {
  name: IconName | (string & {});
  size?: number;
  color?: string;
  weight?: IconWeight;
}

export function Icon({ name, size, color, weight = 'regular' }: IconProps) {
  const t = useTheme();
  const Cmp = isIconName(name) ? icons[name] : icons.Wrench;
  return <Cmp size={size ?? t.size.icon} color={color ?? t.colors.text} weight={weight} />;
}
