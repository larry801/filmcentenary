import React from "react";
import {Link} from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Divider from "@mui/material/Divider";
import Grid from "@mui/material/Grid";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import {alpha, darken} from "@mui/material/styles";
import LocalMoviesIcon from "@mui/icons-material/LocalMovies";
import FortIcon from "@mui/icons-material/Fort";
import WorkspacePremiumIcon from "@mui/icons-material/WorkspacePremium";
import DiamondIcon from "@mui/icons-material/Diamond";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import SwapVertIcon from "@mui/icons-material/SwapVert";
import i18n from "../constant/i18n";
import {getNavGroups, HomeIconKey, NavItem} from "../constant/navigation";
import {applyGameOrder, clearGameOrder, loadGameOrder, saveGameOrder} from "../constant/gameOrder";

const ICONS: Record<HomeIconKey, React.ElementType> = {
    movie: LocalMoviesIcon,
    fort: FortIcon,
    premium: WorkspacePremiumIcon,
    gem: DiamondIcon,
};

type LinkTier = "primary" | "secondary" | "tertiary";

/**
 * Landing page: the game/mode navigation that used to live only in the drawer
 * is now the home page itself. The film lobby is a separate page at /film.
 */
const HomePage = () => {
    i18n.use();
    const [savedOrder, setSavedOrder] = React.useState<string[]>(() => loadGameOrder());
    const [sorting, setSorting] = React.useState(false);
    const groups = applyGameOrder(getNavGroups(), savedOrder);
    const moveGroup = (index: number, offset: number) => {
        const next = [...groups];
        const [group] = next.splice(index, 1);
        next.splice(index + offset, 0, group);
        const order = next.map((item) => item.key);
        setSavedOrder(order);
        saveGameOrder(order);
    };
    const resetOrder = () => {
        clearGameOrder();
        setSavedOrder([]);
    };
    const home = i18n.chain.home;
    return (
        <Container maxWidth="lg" sx={{py: {xs: 2, sm: 4}}}>
            <Box sx={{mb: 3, display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 1.5}}>
                <Box sx={{mr: "auto"}}>
                    <Typography variant="h4" component="h1" gutterBottom sx={{fontWeight: 700}}>
                        {home.title}
                    </Typography>
                    <Typography variant="body1" color="text.secondary">
                        {home.subtitle}
                    </Typography>
                </Box>
                {sorting && (
                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<RestartAltIcon />}
                        disabled={savedOrder.length === 0}
                        onClick={resetOrder}
                        data-testid="hub-sort-reset"
                        sx={{mt: {xs: 0, sm: 0.5}}}
                    >
                        {home.resetOrder}
                    </Button>
                )}
                <Button
                    size="small"
                    variant={sorting ? "contained" : "outlined"}
                    startIcon={<SwapVertIcon />}
                    onClick={() => setSorting((value) => !value)}
                    aria-pressed={sorting}
                    data-testid="hub-sort-toggle"
                    sx={{mt: {xs: 0, sm: 0.5}}}
                >
                    {sorting ? home.finishSorting : home.sortGames}
                </Button>
            </Box>
            <Grid container spacing={3}>
                {groups.map((group, index) => {
                    const accent = group.accent;
                    const Icon = ICONS[group.icon];
                    const tierOf = (item: NavItem): LinkTier =>
                        item.primary ? "primary" : item.tertiary ? "tertiary" : "secondary";
                    const renderLink = (item: NavItem, tier: LinkTier) => {
                        const isPrimary = tier === "primary";
                        const isTertiary = tier === "tertiary";
                        return (
                            <Button
                                key={item.to}
                                component={Link}
                                to={item.to}
                                variant={isPrimary ? "contained" : isTertiary ? "text" : "outlined"}
                                size="small"
                                fullWidth={isPrimary}
                                data-testid={isPrimary ? `hub-primary-${group.key}` : undefined}
                                sx={{
                                    ...(isPrimary
                                        ? {
                                            bgcolor: accent,
                                            color: "#fff",
                                            fontWeight: 600,
                                            py: 1.1,
                                            "&:hover": {bgcolor: darken(accent, 0.12)},
                                        }
                                        : isTertiary
                                            ? {
                                                minWidth: 0,
                                                px: 1,
                                                py: 0.25,
                                                fontSize: "0.8rem",
                                                color: "text.secondary",
                                                "&:hover": {color: accent, bgcolor: alpha(accent, 0.06)},
                                            }
                                            : {
                                                borderColor: alpha(accent, 0.45),
                                                color: accent,
                                                "&:hover": {borderColor: accent, bgcolor: alpha(accent, 0.08)},
                                            }),
                                    "&:focus-visible": {outline: `2px solid ${accent}`, outlineOffset: 2},
                                }}
                            >
                                {item.label}
                            </Button>
                        );
                    };
                    const primaryItems = group.items.filter((item) => tierOf(item) === "primary");
                    const secondaryItems = group.items.filter((item) => tierOf(item) === "secondary");
                    const tertiaryItems = group.items.filter((item) => tierOf(item) === "tertiary");
                    return (
                        <Grid key={group.key} size={{xs: 12, sm: 6}}>
                            <Paper
                                elevation={2}
                                role="group"
                                aria-label={group.title}
                                sx={{
                                    position: "relative",
                                    overflow: "hidden",
                                    height: "100%",
                                    display: "flex",
                                    flexDirection: "column",
                                    border: "1px solid",
                                    borderColor: "divider",
                                    borderRadius: 2,
                                    transition: "transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease",
                                    "&::before": {
                                        content: '""',
                                        position: "absolute",
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        height: 4,
                                        bgcolor: accent,
                                    },
                                    "&:hover": {
                                        transform: "translateY(-2px)",
                                        boxShadow: 6,
                                        borderColor: accent,
                                    },
                                    "&:focus-within": {borderColor: accent},
                                    "@media (prefers-reduced-motion: reduce)": {
                                        transition: "none",
                                        "&:hover": {transform: "none"},
                                    },
                                }}
                            >
                                <Box
                                    sx={{
                                        px: 2.5,
                                        pt: 2.5,
                                        pb: 2,
                                        bgcolor: alpha(accent, 0.08),
                                        borderBottom: "1px solid",
                                        borderColor: "divider",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 1.5,
                                    }}
                                >
                                    <Box
                                        sx={{
                                            width: 44,
                                            height: 44,
                                            flexShrink: 0,
                                            borderRadius: 2,
                                            bgcolor: accent,
                                            color: "#fff",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        <Icon fontSize="medium" aria-hidden="true" />
                                    </Box>
                                    <Box sx={{minWidth: 0, flexGrow: 1}}>
                                        <Typography variant="h6" component="h2" gutterBottom sx={{fontWeight: 700}}>
                                            {group.title}
                                        </Typography>
                                        <Typography variant="body2" color="text.secondary">
                                            {group.description}
                                        </Typography>
                                    </Box>
                                    {sorting && (
                                        <Box sx={{display: "flex", flexShrink: 0, gap: 0.25}}>
                                            <IconButton
                                                size="small"
                                                aria-label={`${home.moveUp}: ${group.title}`}
                                                data-testid={`hub-move-up-${group.key}`}
                                                disabled={index === 0}
                                                onClick={() => moveGroup(index, -1)}
                                            >
                                                <ArrowUpwardIcon fontSize="small" />
                                            </IconButton>
                                            <IconButton
                                                size="small"
                                                aria-label={`${home.moveDown}: ${group.title}`}
                                                data-testid={`hub-move-down-${group.key}`}
                                                disabled={index === groups.length - 1}
                                                onClick={() => moveGroup(index, 1)}
                                            >
                                                <ArrowDownwardIcon fontSize="small" />
                                            </IconButton>
                                        </Box>
                                    )}
                                </Box>
                                <Box
                                    sx={{
                                        px: 2.5,
                                        pt: 2.5,
                                        pb: 2,
                                        flexGrow: 1,
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 2,
                                    }}
                                >
                                    {primaryItems.map((item) => renderLink(item, "primary"))}
                                    {secondaryItems.length > 0 && (
                                        <Box sx={{display: "flex", flexWrap: "wrap", gap: 1}}>
                                            {secondaryItems.map((item) => renderLink(item, "secondary"))}
                                        </Box>
                                    )}
                                    {tertiaryItems.length > 0 && (
                                        <Box sx={{mt: "auto"}}>
                                            <Divider sx={{mb: 1}} />
                                            <Box sx={{display: "flex", flexWrap: "wrap", gap: 0.5, mx: -1}}>
                                                {tertiaryItems.map((item) => renderLink(item, "tertiary"))}
                                            </Box>
                                        </Box>
                                    )}
                                </Box>
                            </Paper>
                        </Grid>
                    );
                })}
            </Grid>
        </Container>
    );
};

export default HomePage;
