/**
 * Curated icon registry with per-icon deep imports: importing from the package root
 * makes Metro bundle every Phosphor icon (~1.500), since it does not tree-shake.
 */
import { type Icon } from 'phosphor-react-native';
import { ArrowLeftIcon as ArrowLeft } from 'phosphor-react-native/src/icons/ArrowLeft';
import { ArrowRightIcon as ArrowRight } from 'phosphor-react-native/src/icons/ArrowRight';
import { BatteryChargingIcon as BatteryCharging } from 'phosphor-react-native/src/icons/BatteryCharging';
import { BellIcon as Bell } from 'phosphor-react-native/src/icons/Bell';
import { BriefcaseIcon as Briefcase } from 'phosphor-react-native/src/icons/Briefcase';
import { BroomIcon as Broom } from 'phosphor-react-native/src/icons/Broom';
import { BugIcon as Bug } from 'phosphor-react-native/src/icons/Bug';
import { CalendarBlankIcon as CalendarBlank } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CalendarXIcon as CalendarX } from 'phosphor-react-native/src/icons/CalendarX';
import { PauseIcon as Pause } from 'phosphor-react-native/src/icons/Pause';
import { PlayIcon as Play } from 'phosphor-react-native/src/icons/Play';
import { RepeatIcon as Repeat } from 'phosphor-react-native/src/icons/Repeat';
import { CarIcon as Car } from 'phosphor-react-native/src/icons/Car';
import { CaretRightIcon as CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { ChatCircleIcon as ChatCircle } from 'phosphor-react-native/src/icons/ChatCircle';
import { CheckIcon as Check } from 'phosphor-react-native/src/icons/Check';
import { ClipboardTextIcon as ClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { ClockIcon as Clock } from 'phosphor-react-native/src/icons/Clock';
import { QrCodeIcon as QrCode } from 'phosphor-react-native/src/icons/QrCode';
import { CreditCardIcon as CreditCard } from 'phosphor-react-native/src/icons/CreditCard';
import { CopyIcon as Copy } from 'phosphor-react-native/src/icons/Copy';
import { CouchIcon as Couch } from 'phosphor-react-native/src/icons/Couch';
import { CrosshairIcon as Crosshair } from 'phosphor-react-native/src/icons/Crosshair';
import { CylinderIcon as Cylinder } from 'phosphor-react-native/src/icons/Cylinder';
import { DropIcon as Drop } from 'phosphor-react-native/src/icons/Drop';
import { FileTextIcon as FileText } from 'phosphor-react-native/src/icons/FileText';
import { GearSixIcon as GearSix } from 'phosphor-react-native/src/icons/GearSix';
import { HammerIcon as Hammer } from 'phosphor-react-native/src/icons/Hammer';
import { HandCoinsIcon as HandCoins } from 'phosphor-react-native/src/icons/HandCoins';
import { HouseIcon as House } from 'phosphor-react-native/src/icons/House';
import { InfoIcon as Info } from 'phosphor-react-native/src/icons/Info';
import { KeyIcon as Key } from 'phosphor-react-native/src/icons/Key';
import { LightningIcon as Lightning } from 'phosphor-react-native/src/icons/Lightning';
import { LockKeyIcon as LockKey } from 'phosphor-react-native/src/icons/LockKey';
import { MagnifyingGlassIcon as MagnifyingGlass } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { MapPinIcon as MapPin } from 'phosphor-react-native/src/icons/MapPin';
import { PackageIcon as Package } from 'phosphor-react-native/src/icons/Package';
import { PaintRollerIcon as PaintRoller } from 'phosphor-react-native/src/icons/PaintRoller';
import { PaperPlaneRightIcon as PaperPlaneRight } from 'phosphor-react-native/src/icons/PaperPlaneRight';
import { PencilSimpleIcon as PencilSimple } from 'phosphor-react-native/src/icons/PencilSimple';
import { PipeIcon as Pipe } from 'phosphor-react-native/src/icons/Pipe';
import { PlantIcon as Plant } from 'phosphor-react-native/src/icons/Plant';
import { ListChecksIcon as ListChecks } from 'phosphor-react-native/src/icons/ListChecks';
import { MinusIcon as Minus } from 'phosphor-react-native/src/icons/Minus';
import { PlusIcon as Plus } from 'phosphor-react-native/src/icons/Plus';
import { SignInIcon as SignIn } from 'phosphor-react-native/src/icons/SignIn';
import { QuestionIcon as Question } from 'phosphor-react-native/src/icons/Question';
import { ReceiptIcon as Receipt } from 'phosphor-react-native/src/icons/Receipt';
import { RulerIcon as Ruler } from 'phosphor-react-native/src/icons/Ruler';
import { SealCheckIcon as SealCheck } from 'phosphor-react-native/src/icons/SealCheck';
import { ShieldCheckIcon as ShieldCheck } from 'phosphor-react-native/src/icons/ShieldCheck';
import { SignOutIcon as SignOut } from 'phosphor-react-native/src/icons/SignOut';
import { SnowflakeIcon as Snowflake } from 'phosphor-react-native/src/icons/Snowflake';
import { SparkleIcon as Sparkle } from 'phosphor-react-native/src/icons/Sparkle';
import { SquareIcon as Square } from 'phosphor-react-native/src/icons/Square';
import { StarIcon as Star } from 'phosphor-react-native/src/icons/Star';
import { SwimmingPoolIcon as SwimmingPool } from 'phosphor-react-native/src/icons/SwimmingPool';
import { TShirtIcon as TShirt } from 'phosphor-react-native/src/icons/TShirt';
import { TimerIcon as Timer } from 'phosphor-react-native/src/icons/Timer';
import { TireIcon as Tire } from 'phosphor-react-native/src/icons/Tire';
import { TrashIcon as Trash } from 'phosphor-react-native/src/icons/Trash';
import { TreeIcon as Tree } from 'phosphor-react-native/src/icons/Tree';
import { TruckIcon as Truck } from 'phosphor-react-native/src/icons/Truck';
import { UserIcon as User } from 'phosphor-react-native/src/icons/User';
import { WallIcon as Wall } from 'phosphor-react-native/src/icons/Wall';
import { WarningIcon as Warning } from 'phosphor-react-native/src/icons/Warning';
import { WrenchIcon as Wrench } from 'phosphor-react-native/src/icons/Wrench';

export const icons = {
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  Bell,
  Briefcase,
  Broom,
  Bug,
  CalendarBlank,
  CalendarX,
  Pause,
  Play,
  Repeat,
  Car,
  CaretRight,
  ChatCircle,
  Check,
  ClipboardText,
  Clock,
  QrCode,
  CreditCard,
  Copy,
  Couch,
  Crosshair,
  Cylinder,
  Drop,
  FileText,
  GearSix,
  Hammer,
  HandCoins,
  House,
  Info,
  Key,
  Lightning,
  LockKey,
  MagnifyingGlass,
  MapPin,
  Package,
  PaintRoller,
  PaperPlaneRight,
  PencilSimple,
  Pipe,
  Plant,
  ListChecks,
  Minus,
  Plus,
  SignIn,
  Question,
  Receipt,
  Ruler,
  SealCheck,
  ShieldCheck,
  SignOut,
  Snowflake,
  Sparkle,
  Square,
  Star,
  SwimmingPool,
  TShirt,
  Timer,
  Tire,
  Trash,
  Tree,
  Truck,
  User,
  Wall,
  Warning,
  Wrench,
} satisfies Record<string, Icon>;

export type IconName = keyof typeof icons;

export function isIconName(name: string): name is IconName {
  return Object.prototype.hasOwnProperty.call(icons, name);
}
