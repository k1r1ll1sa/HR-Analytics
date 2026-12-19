import {
  BarChart3,
  BookOpen,
  Building2,
  ClipboardList,
  Send,
} from 'lucide-react'

export type DashboardSection =
  | 'structure'
  | 'courses'
  | 'surveys'
  | 'launch'
  | 'results'

interface DashboardNavProps {
  active: DashboardSection
}

export function DashboardNav({ active }: DashboardNavProps) {
  return (
    <nav className="dashboard-nav" aria-label="Разделы панели">
      <a
        href="/dashboard"
        className={active === 'structure' ? 'is-active' : undefined}
      >
        <Building2 size={17} />
        Структура
      </a>
      <a
        href="/dashboard?tab=courses"
        className={active === 'courses' ? 'is-active' : undefined}
      >
        <BookOpen size={17} />
        Обучение
      </a>
      <a
        href="/dashboard?tab=surveys"
        className={active === 'launch' ? 'is-active' : undefined}
      >
        <Send size={17} />
        Назначения
      </a>
      <a
        href="/surveys"
        className={active === 'surveys' ? 'is-active' : undefined}
      >
        <ClipboardList size={17} />
        Опросники
      </a>
      <a
        href="/results"
        className={active === 'results' ? 'is-active' : undefined}
      >
        <BarChart3 size={17} />
        Результаты
      </a>
    </nav>
  )
}
