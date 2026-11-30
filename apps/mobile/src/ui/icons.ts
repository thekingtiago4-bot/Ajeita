/**
 * Curated icon registry with per-icon deep imports: importing from the package root
 * makes Metro bundle every Phosphor icon (~1.500), since it does not tree-shake.
 */
import { type Icon } from 'phosphor-react-native';
import { ArrowLeftIcon as ArrowLeft } from 'phosphor-react-native/src/icons/ArrowLeft';
import { ArrowRightIcon as ArrowRight } from 'phosphor-react-native/src/icons/ArrowRight';
import { BatteryChargingIcon as BatteryCharging } from 'phosphor-react-native/src/icons/BatteryCharging';
import { BellIcon as Bell } from 'phosphor-react-native/src/icons/Bell';
import { BroomIcon as Broom } from 'phosphor-react-native/src/icons/Broom';
import { BugIcon as Bug } from 'phosphor-react-native/src/icons/Bug';
import { CalendarBlankIcon as CalendarBlank } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CarIcon as Car } from 'phosphor-react-native/src/icons/Car';
import { CaretRightIcon as CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { ChatCircleIcon as ChatCircle } from 'phosphor-react-native/src/icons/ChatCircle';
import { CheckIcon as Check } from 'phosphor-react-native/src/icons/Check';
import { ClockIcon as Clock } from 'phosphor-react-native/src/icons/Clock';
import { CouchIcon as Couch } from 'phosphor-react-native/src/icons/Couch';
import { CylinderIcon as Cylinder } from 'phosphor-react-native/src/icons/Cylinder';
import { DropIcon as Drop } from 'phosphor-react-native/src/icons/Drop';
import { GearSixIcon as GearSix } from 'phosphor-react-native/src/icons/GearSix';
import { HammerIcon as Hammer } from 'phosphor-react-native/src/icons/Hammer';
import { HouseIcon as House } from 'phosphor-react-native/src/icons/House';
import { KeyIcon as Key } from 'phosphor-react-native/src/icons/Key';
import { LightningIcon as Lightning } from 'phosphor-react-native/src/icons/Lightning';
import { LockKeyIcon as LockKey } from 'phosphor-react-native/src/icons/LockKey';
import { MagnifyingGlassIcon as MagnifyingGlass } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { MapPinIcon as MapPin } from 'phosphor-react-native/src/icons/MapPin';
import { PackageIcon as Package } from 'phosphor-react-native/src/icons/Package';
import { PaintRollerIcon as PaintRoller } from 'phosphor-react-native/src/icons/PaintRoller';
import { PipeIcon as Pipe } from 'phosphor-react-native/src/icons/Pipe';
import { PlantIcon as Plant } from 'phosphor-react-native/src/icons/Plant';
import { ReceiptIcon as Receipt } from 'phosphor-react-native/src/icons/Receipt';
import { RulerIcon as Ruler } from 'phosphor-react-native/src/icons/Ruler';
import { SealCheckIcon as SealCheck } from 'phosphor-react-native/src/icons/SealCheck';
import { SnowflakeIcon as Snowflake } from 'phosphor-react-native/src/icons/Snowflake';
import { SparkleIcon as Sparkle } from 'phosphor-react-native/src/icons/Sparkle';
import { SquareIcon as Square } from 'phosphor-react-native/src/icons/Square';
import { StarIcon as Star } from 'phosphor-react-native/src/icons/Star';
import { SwimmingPoolIcon as SwimmingPool } from 'phosphor-react-native/src/icons/SwimmingPool';
import { TShirtIcon as TShirt } from 'phosphor-react-native/src/icons/TShirt';
import { TireIcon as Tire } from 'phosphor-react-native/src/icons/Tire';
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
  Broom,
  Bug,
  CalendarBlank,
  Car,
  CaretRight,
  ChatCircle,
  Check,
  Clock,
  Couch,
  Cylinder,
  Drop,
  GearSix,
  Hammer,
  House,
  Key,
  Lightning,
  LockKey,
  MagnifyingGlass,
  MapPin,
  Package,
  PaintRoller,
  Pipe,
  Plant,
  Receipt,
  Ruler,
  SealCheck,
  Snowflake,
  Sparkle,
  Square,
  Star,
  SwimmingPool,
  TShirt,
  Tire,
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
