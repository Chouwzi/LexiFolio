import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderOpen,
  Library,
  PanelLeft,
  Settings,
} from 'lucide-react';
import type { Deck } from '../../types/vocab';
import { getChildDecks, getRootDecks } from '../../engine/deckTree';
import { Button } from '../ui';

export type NavTabId = 'today' | 'decks' | 'import' | 'stats' | 'settings';

export interface SidebarDeckSummary {
  deck: Deck;
  dueCount: number;
  totalCount: number;
}

export interface BreadcrumbItem {
  id: string;
  label: string;
  onClick?: () => void;
}

export interface AppShellProps {
  activeTab: NavTabId;
  activeDeckId: string | null;
  pageTitle: string;
  breadcrumbs?: BreadcrumbItem[];
  showBackButton?: boolean;
  onBack?: () => void;
  toolbarTrailing?: React.ReactNode;
  totalDueCount: number;
  deckSummaries: SidebarDeckSummary[];
  onSelectTab: (tab: NavTabId) => void;
  onSelectDeck: (deckId: string) => void;
  children: React.ReactNode;
}

interface NavItemDef {
  id: NavTabId;
  sidebarLabel: string;
  tabLabel: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'today', sidebarLabel: 'Học hôm nay', tabLabel: 'Hôm nay', icon: BookOpenCheck },
  { id: 'decks', sidebarLabel: 'Bộ thẻ', tabLabel: 'Bộ thẻ', icon: Library },
  { id: 'import', sidebarLabel: 'Nhập nhanh', tabLabel: 'Nhập thẻ', icon: FilePlus2 },
  { id: 'stats', sidebarLabel: 'Tiến độ FSRS', tabLabel: 'Tiến độ', icon: BarChart3 },
  { id: 'settings', sidebarLabel: 'Cài đặt', tabLabel: 'Cài đặt', icon: Settings },
];

export function AppShell({
  activeTab,
  activeDeckId,
  pageTitle,
  breadcrumbs,
  showBackButton = false,
  onBack,
  toolbarTrailing,
  totalDueCount,
  deckSummaries,
  onSelectTab,
  onSelectDeck,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Root decks with children are expanded by default; track explicitly collapsed root IDs
  const [collapsedRootIds, setCollapsedRootIds] = useState<Record<string, boolean>>({});

  const summaryById = useMemo(() => {
    const map = new Map<string, SidebarDeckSummary>();
    for (const s of deckSummaries) map.set(s.deck.id, s);
    return map;
  }, [deckSummaries]);

  const allDecks = useMemo(() => deckSummaries.map((s) => s.deck), [deckSummaries]);
  const rootDecks = useMemo(() => getRootDecks(allDecks), [allDecks]);

  const toggleRootExpand = (rootId: string) => {
    setCollapsedRootIds((prev) => ({ ...prev, [rootId]: !prev[rootId] }));
  };

  return (
    <div
      className={[
        'app-shell',
        sidebarCollapsed ? 'app-shell--sidebar-collapsed' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Regular-width macOS-style 2-Level Outline Liquid Glass Sidebar (>= 900px) */}
      <aside className="app-sidebar chrome-glass" aria-label="Điều hướng chính">
        <div className="app-sidebar__header">
          <div className="app-brand-mark" aria-hidden="true">
            <BookOpen size={16} strokeWidth={2} />
          </div>
          <div>
            <div className="app-sidebar__brand-name">LexiFolio</div>
            <div className="app-sidebar__brand-sub">FSRS-5 &amp; IPA Studio</div>
          </div>
        </div>

        <nav className="app-sidebar__nav" aria-label="Khu vực học tập">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeTab === item.id && !activeDeckId;
            return (
              <button
                key={item.id}
                type="button"
                className="app-sidebar__item"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
              >
                <span className="app-sidebar__item-left">
                  <Icon size={18} strokeWidth={1.75} aria-hidden />
                  <span className="app-sidebar__item-label">{item.sidebarLabel}</span>
                </span>
                {item.id === 'today' && totalDueCount > 0 ? (
                  <span
                    className="app-sidebar__count app-sidebar__count--due"
                    aria-label={`${totalDueCount} thẻ cần ôn hôm nay`}
                  >
                    {totalDueCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {rootDecks.length > 0 ? (
          <>
            <div className="app-sidebar__section-label">Bộ thẻ của bạn</div>
            <nav className="app-sidebar__deck-list" aria-label="Danh sách bộ thẻ">
              {rootDecks.map((rootDeck) => {
                const rootSummary = summaryById.get(rootDeck.id);
                const children = getChildDecks(allDecks, rootDeck.id);
                const hasChildren = children.length > 0;
                const isExpanded = !collapsedRootIds[rootDeck.id];
                const isRootSelected = activeDeckId === rootDeck.id;
                const rootDue = rootSummary?.dueCount ?? 0;
                const rootTotal = rootSummary?.totalCount ?? 0;

                return (
                  <div key={rootDeck.id} className="app-sidebar__deck-group">
                    <div className="app-sidebar__deck-row">
                      {hasChildren ? (
                        <button
                          type="button"
                          className="app-sidebar__chevron-btn"
                          aria-label={
                            isExpanded
                              ? `Thu gọn bộ con của ${rootDeck.title}`
                              : `Mở rộng bộ con của ${rootDeck.title}`
                          }
                          aria-expanded={isExpanded}
                          onClick={() => toggleRootExpand(rootDeck.id)}
                        >
                          {isExpanded ? (
                            <ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <ChevronRight size={15} strokeWidth={2} aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        <span className="app-sidebar__chevron-spacer" aria-hidden="true" />
                      )}

                      <button
                        type="button"
                        className="app-sidebar__item"
                        aria-current={isRootSelected ? 'page' : undefined}
                        onClick={() => onSelectDeck(rootDeck.id)}
                      >
                        <span className="app-sidebar__item-left">
                          <FolderOpen size={17} strokeWidth={1.75} aria-hidden />
                          <span className="app-sidebar__item-label">{rootDeck.title}</span>
                        </span>
                        <span
                          className={[
                            'app-sidebar__count',
                            rootDue > 0 ? 'app-sidebar__count--due' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          title={
                            rootDue > 0
                              ? `${rootDue} thẻ đến hạn / ${rootTotal} tổng số thẻ`
                              : `${rootTotal} thẻ`
                          }
                        >
                          {rootDue > 0 ? rootDue : rootTotal}
                        </span>
                      </button>
                    </div>

                    {hasChildren && isExpanded ? (
                      <div
                        className="app-sidebar__subdeck-list"
                        role="group"
                        aria-label={`Bộ thẻ con của ${rootDeck.title}`}
                      >
                        {children.map((child) => {
                          const childSummary = summaryById.get(child.id);
                          const childDue = childSummary?.dueCount ?? 0;
                          const childTotal = childSummary?.totalCount ?? 0;
                          const isChildSelected = activeDeckId === child.id;

                          return (
                            <button
                              key={child.id}
                              type="button"
                              className="app-sidebar__item app-sidebar__subdeck-item"
                              aria-current={isChildSelected ? 'page' : undefined}
                              onClick={() => onSelectDeck(child.id)}
                            >
                              <span className="app-sidebar__item-left">
                                <span className="app-sidebar__item-label">{child.title}</span>
                              </span>
                              <span
                                className={[
                                  'app-sidebar__count',
                                  childDue > 0 ? 'app-sidebar__count--due' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={
                                  childDue > 0
                                    ? `${childDue} thẻ đến hạn / ${childTotal} thẻ`
                                    : `${childTotal} thẻ`
                                }
                              >
                                {childDue > 0 ? childDue : childTotal}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </nav>
          </>
        ) : null}
      </aside>

      {/* Main Content Area + Sticky Liquid Glass Top Toolbar */}
      <div className="app-main-wrap">
        <header className="app-toolbar chrome-glass">
          <div className="app-toolbar__leading">
            <Button
              variant="plain"
              iconOnly
              size="sm"
              className="app-sidebar-toggle"
              aria-label={sidebarCollapsed ? 'Hiện thanh bên' : 'Ẩn thanh bên'}
              aria-pressed={!sidebarCollapsed}
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              <PanelLeft size={19} strokeWidth={1.75} aria-hidden="true" />
            </Button>

            {breadcrumbs && breadcrumbs.length > 0 ? (
              <nav className="app-breadcrumbs" aria-label="Đường dẫn vị trí">
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      {idx > 0 ? (
                        <ChevronRight
                          size={15}
                          strokeWidth={1.75}
                          className="app-breadcrumbs__sep"
                          aria-hidden="true"
                        />
                      ) : null}
                      {isLast || !crumb.onClick ? (
                        <span className="app-breadcrumbs__current" aria-current="page">
                          {crumb.label}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="app-breadcrumbs__link"
                          onClick={crumb.onClick}
                        >
                          {idx === 0 ? (
                            <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                          ) : null}
                          <span>{crumb.label}</span>
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </nav>
            ) : (
              <>
                {showBackButton && onBack ? (
                  <Button variant="plain" size="sm" onClick={onBack}>
                    <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span>Bộ thẻ</span>
                  </Button>
                ) : (
                  <div className="app-brand-compact">
                    <div className="app-brand-mark" aria-hidden="true">
                      <BookOpen size={15} strokeWidth={2} />
                    </div>
                  </div>
                )}

                <span className="app-toolbar__title">{pageTitle}</span>
              </>
            )}
          </div>

          {toolbarTrailing ? (
            <div className="app-toolbar__trailing">{toolbarTrailing}</div>
          ) : null}
        </header>

        <main className="app-content">{children}</main>
      </div>

      {/* Compact-width iOS-style Floating Liquid Glass Bottom Tab Bar (< 900px) */}
      <nav className="app-tabbar chrome-glass" aria-label="Thanh điều hướng dưới">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isCurrent = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="app-tabbar__item"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <Icon size={20} strokeWidth={isCurrent ? 2.1 : 1.75} aria-hidden />
              <span>{item.tabLabel}</span>
              {item.id === 'today' && totalDueCount > 0 ? (
                <span className="app-tabbar__badge" aria-hidden="true">
                  {totalDueCount > 99 ? '99+' : totalDueCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
