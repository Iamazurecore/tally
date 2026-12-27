import {
  Baby, Banknote, BookOpen, Briefcase, Building2, Bus, Car, CircleEllipsis, Coffee, CreditCard, Dog, Dumbbell, Film, Fuel,
  Gamepad2, Gift, Globe, GraduationCap, Hammer, HandCoins, HeartPulse, House, Laptop, Leaf, Music, Phone, PiggyBank, Plane, Play,
  Receipt, Repeat, Scissors, Shield, Shirt, ShoppingBag, ShoppingBasket, Smartphone, Sofa, Tag, Ticket, TrainFront, TrendingUp,
  Undo2, User, Users, Utensils, Wifi, Zap, type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import type { Category } from '../lib/types';

export const ICONS: Record<string, LucideIcon> = {
  'shopping-basket': ShoppingBasket, utensils: Utensils, train: TrainFront, house: House, repeat: Repeat, 'shopping-bag': ShoppingBag,
  zap: Zap, 'heart-pulse': HeartPulse, 'graduation-cap': GraduationCap, ticket: Ticket, user: User, 'piggy-bank': PiggyBank,
  'circle-ellipsis': CircleEllipsis, briefcase: Briefcase, laptop: Laptop, gift: Gift, undo: Undo2, tag: Tag, play: Play, receipt: Receipt,
  bus: Bus, car: Car, fuel: Fuel, plane: Plane, coffee: Coffee, shirt: Shirt, dumbbell: Dumbbell, music: Music, film: Film, gamepad: Gamepad2,
  book: BookOpen, phone: Phone, smartphone: Smartphone, wifi: Wifi, globe: Globe, 'credit-card': CreditCard, banknote: Banknote, coins: HandCoins,
  trending: TrendingUp, building: Building2, sofa: Sofa, hammer: Hammer, scissors: Scissors, dog: Dog, baby: Baby, users: Users, leaf: Leaf, shield: Shield,
};

export const hue = (color: string) => `var(--c-${color})`;

export function CatIcon({ cat, size = 40 }: { cat: Pick<Category, 'icon' | 'color'>; size?: number }) {
  const Icon = ICONS[cat.icon] ?? Tag;
  const c = hue(cat.color);
  const style: CSSProperties = { width: size, height: size, color: c, background: `color-mix(in srgb, ${c} 13%, transparent)` };
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full" style={style}>
      <Icon size={size * 0.46} strokeWidth={1.9} />
    </span>
  );
}
