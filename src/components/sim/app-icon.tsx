import {
  Activity,
  BookOpen,
  CalendarRange,
  ChartNoAxesColumn,
  FileSignature,
  FileText,
  Files,
  GitBranch,
  Inbox,
  Landmark,
  LifeBuoy,
  Map,
  MessagesSquare,
  Network,
  Receipt,
  Scale,
  ScrollText,
  Sheet,
  ShoppingCart,
  SquareTerminal,
  UsersRound,
  Workflow,
  type LucideIcon,
} from "lucide-react";

const ICON: Record<string, LucideIcon> = {
  analytics: ChartNoAxesColumn,
  feedback: MessagesSquare,
  roadmap: Map,
  docs: FileText,
  capacity: CalendarRange,
  crm: UsersRound,
  tickets: LifeBuoy,
  contracts: FileSignature,
  kb: BookOpen,
  status: Activity,
  invoices: Receipt,
  po: ShoppingCart,
  vendors: Landmark,
  ledger: BookOpen,
  sheets: Sheet,
  policy: Scale,
  repo: GitBranch,
  ci: Workflow,
  metrics: Activity,
  logs: ScrollText,
  infra: Network,
  terminal: SquareTerminal,
  messages: Inbox,
};

/** Each application of the simulated company keeps one symbol everywhere it appears. */
export function AppIcon({ app, size = 16, className }: { app: string; size?: number; className?: string }) {
  const Icon = ICON[app] ?? Files;
  return <Icon size={size} strokeWidth={1.8} className={className} aria-hidden="true" />;
}
