import i18n from "./i18n";
import {applyGameOrder, loadGameOrder} from "./gameOrder";
import ieTokens from "../imperialElegy/design/tokens.json";

export interface NavItem {
    to: string;
    label: string;
    /** Marks each group's headline action (multiplayer / create match). */
    primary?: boolean;
    /** Marks compact tool links (card list, rules, manual, stats) shown in the card footer. */
    tertiary?: boolean;
}

/** Icon keys for the home hub; mapped to `@mui/icons-material` in `home.tsx`. */
export type HomeIconKey = 'movie' | 'fort' | 'premium' | 'gem';

export interface NavGroup {
    key: string;
    title: string;
    items: NavItem[];
    /** Deep brand color that keeps white text at >= 4.5:1; reused from each game's tokens. */
    accent: string;
    description: string;
    icon: HomeIconKey;
}

/**
 * Single source of truth for the app's navigation. The home page renders these
 * groups as cards and the app-bar drawer renders them as a list. Call it on
 * every render so the labels follow the active locale.
 */
export const getNavGroups = (): NavGroup[] => {
    const drawer = i18n.chain.drawer;
    const home = i18n.chain.home;
    const groups: NavGroup[] = [
        {
            key: 'film',
            title: drawer.section.film,
            accent: '#4b3f8f',
            icon: 'movie',
            description: home.description.film,
            items: [
                {to: '/film', label: drawer.film.multiplayer, primary: true},
                {to: '/local2p', label: drawer.film.local2p},
                {to: '/local3p', label: drawer.film.local3p},
                {to: '/local4p', label: drawer.film.local4p},
                // 每个游戏都有自己的卡表；规则、帮助、使用手册和对局数据
                // 目前仅适用于电影百年，直接归在这个游戏下面，不单独成组。
                {to: '/cards', label: drawer.cards, tertiary: true},
                {to: '/about', label: drawer.about, tertiary: true},
                {to: '/manual', label: drawer.manual, tertiary: true},
                {to: '/match-stats', label: drawer.matchStats, tertiary: true},
            ],
        },
        {
            key: 'songJinn',
            title: drawer.section.songJinn,
            // Same value as --sj-accent (src/songJinn/styles/sj-tokens.css); the
            // custom property is scoped to .sj-surface so it cannot resolve here.
            accent: '#8F4A14',
            icon: 'fort',
            description: home.description.songJinn,
            items: [
                {to: '/songJinn', label: drawer.songJinn.multiplayer, primary: true},
                {to: '/local', label: drawer.songJinn.local},
                {to: '/cards/songJinn', label: drawer.cards, tertiary: true},
            ],
        },
        {
            key: 'imperialElegy',
            title: drawer.section.imperialElegy,
            accent: ieTokens.color.brass,
            icon: 'premium',
            description: home.description.imperialElegy,
            items: [
                {to: '/imperialElegy', label: drawer.imperialElegy.multiplayer, primary: true},
                {to: '/localIE/solo', label: drawer.imperialElegy.solo},
                {to: '/localIE', label: drawer.imperialElegy.local},
                {to: '/cards/imperialElegy', label: drawer.cards, tertiary: true},
            ],
        },
        {
            key: 'virginQueen',
            title: drawer.section.virginQueen,
            // Same value as --vq-accent-strong (src/virginQueen/ui/tokens.css);
            // the custom property is scoped to .vq-surface so it cannot resolve here.
            accent: '#5b4212',
            icon: 'gem',
            description: home.description.virginQueen,
            items: [
                {to: '/virginQueen', label: drawer.virginQueen.multiplayer, primary: true},
                {to: '/localVQ', label: drawer.virginQueen.local},
                {to: '/localVQ/tutorial', label: drawer.virginQueen.tutorial},
                {to: '/cards/virginQueen', label: drawer.cards, tertiary: true},
            ],
        },
    ];
    // Imperial Elegy is the default second game, regardless of where its
    // definition above sits.
    return applyGameOrder(groups, ['film', 'imperialElegy', 'songJinn', 'virginQueen']);
};

/**
 * The groups in the player's saved order (or the default order when none is
 * saved). Both the home page and the drawer read this so they stay in step.
 */
export const getOrderedNavGroups = (): NavGroup[] =>
    applyGameOrder(getNavGroups(), loadGameOrder());
