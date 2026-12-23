import {Link, useLocation} from 'react-router-dom'
import React from "react";
import Drawer from "@mui/material/Drawer";
import MenuIcon from '@mui/icons-material/Menu';
import HomeIcon from '@mui/icons-material/Home';
import PersonIcon from '@mui/icons-material/Person';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import i18n from "../constant/i18n";
import AppBar from '@mui/material/AppBar';
import IconButton from '@mui/material/IconButton';
import Toolbar from '@mui/material/Toolbar';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Divider from '@mui/material/Divider';
import Box from '@mui/material/Box';
import Switch from "@mui/material/Switch"
import {styled} from '@mui/material/styles';
import Grid from "@mui/material/Grid";
import Typography from "@mui/material/Typography";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import {getOrderedNavGroups} from "../constant/navigation";
import {loadPlayerName, savePlayerName} from "../api/localStorage";
import BuildInfo from "./build-info";

const MUIDrawer = Drawer;


const AntSwitch = styled(Switch)(({theme}) => ({
    width: 28,
    height: 16,
    padding: 0,
    display: 'flex',
    '& .MuiSwitch-switchBase': {
        padding: 2,
        color: theme.palette.grey[500],
        '&.Mui-checked': {
            transform: 'translateX(12px)',
            color: theme.palette.common.white,
            '& + .MuiSwitch-track': {
                opacity: 1,
                backgroundColor: theme.palette.primary.main,
                borderColor: theme.palette.primary.main,
            },
        },
    },
    '& .MuiSwitch-thumb': {
        width: 12,
        height: 12,
        boxShadow: 'none',
    },
    '& .MuiSwitch-track': {
        border: `1px solid ${theme.palette.grey[500]}`,
        borderRadius: 16 / 2,
        opacity: 1,
        backgroundColor: theme.palette.common.white,
    },
}));

const DrawerAppBar = () => {

    i18n.use();
    const {pathname} = useLocation();
    const isVQ = /^\/(localVQ(?:\/|$)|join\/virginQueen\/)/.test(pathname);
    const isIE = /^\/(localIE(?:\/|$)|imperialElegy(?:\/|$)|join\/imperialElegy\/)/.test(pathname);
    const [open, setOpen] = React.useState(false);
    // Derive the switch position from the active locale: the app starts in
    // zh_CN, so a hard-coded `true` made the first click a no-op.
    const checked = i18n.getLocaleName() === "en";
    const [playerName, setPlayerName] = React.useState(loadPlayerName() || "");
    const [nameEdited, setNameEdited] = React.useState(false);
    const handleOpen = () => setOpen(true);
    const handleClose = () => setOpen(false);
    // The Imperial Elegy board folds this bar into its own status row: while a
    // board is mounted the bar is hidden and the strip's ☰ menu opens the same
    // navigation drawer through this event.
    React.useEffect(() => {
        const openFromBoard = () => setOpen(true);
        window.addEventListener("ie:open-site-drawer", openFromBoard);
        return () => window.removeEventListener("ie:open-site-drawer", openFromBoard);
    }, []);
    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        if(event.target.checked){
            i18n.locale("en").then(()=>{});
        }else {
            i18n.locale("zh_CN").then(()=>{});
        }
    };
    const handleNameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setPlayerName(event.target.value);
        setNameEdited(true);
    };
    const handleNameBlur = () => {
        if (nameEdited) {
            savePlayerName(playerName);
            setNameEdited(false);
        }
    };
    const handleNameKeyDown = (event: React.KeyboardEvent) => {
        if (event.key === "Enter") {
            savePlayerName(playerName);
            setNameEdited(false);
            (event.target as HTMLInputElement).blur();
        }
    };
    const drawer = i18n.chain.drawer;
    const navGroups = getOrderedNavGroups();
    return <React.Fragment>
        {/* `viewport-fit=cover` makes the status bar part of the page, so the
            bar pays its own inset back on every route; the IE and VQ boards
            offset 48 px and stay in step through `--vq-appbar-height` /
            `.ie-board` / `.ie-local`. */}
        <AppBar position={"sticky"} sx={{
            paddingTop: "env(safe-area-inset-top, 0px)",
            ...(isIE || isVQ
                ? {height: "calc(48px + env(safe-area-inset-top, 0px))", bgcolor: "#211b16", color: "#ead7af", boxShadow: "none", borderBottom: "1px solid #80633a"}
                : {}),
        }}>
        <Toolbar sx={isVQ || isIE ? {minHeight: "47px !important", gap: 1} : undefined}>
            <IconButton
                color="inherit"
                aria-label={i18n.chain.drawer.navigation}
                data-testid="drawer-open"
                onClick={handleOpen}
                edge="start"
            >
                <MenuIcon/>
            </IconButton>
            {pathname !== "/" && (
                <IconButton component={Link} to="/" color="inherit" aria-label={drawer.home} sx={{ml: 1}}>
                    <HomeIcon/>
                </IconButton>
            )}
            {/* On a phone the two language names and the game mark push the row
                past 320 px and wrap the fixed-height bar; the switch keeps its
                accessible name and the mark is decorative. */}
            <Typography component="div">
                <Grid component="label" container spacing={1} sx={{alignItems: 'center'}}>
                    <Grid sx={{display: {xs: 'none', sm: 'block'}}}>中文</Grid>
                    <Grid>
                        <AntSwitch checked={checked} onChange={handleChange} name="locale-switch"
                            slotProps={{input: {'aria-label': checked ? "Switch to Chinese" : "切换为英文"}}}/>
                    </Grid>
                    <Grid sx={{display: {xs: 'none', sm: 'block'}}}>English</Grid>
                </Grid>
            </Typography>
            <TextField
                value={playerName}
                onChange={handleNameChange}
                onBlur={handleNameBlur}
                onKeyDown={handleNameKeyDown}
                placeholder={i18n.chain.drawer.playerNamePlaceholder}
                size="small"
                variant="standard"
                sx={{ml: 'auto', mr: 0.5, maxWidth: {xs: 96, sm: 200}, minWidth: 0}}
                slotProps={{
                    htmlInput: {maxLength: 7},
                    input: {
                        disableUnderline: true,
                        startAdornment: (
                            <InputAdornment position="start" sx={{mr: 0.25}}>
                                <PersonIcon fontSize="small"/>
                                <ChevronRightIcon fontSize="small"/>
                            </InputAdornment>
                        ),
                    },
                }}
            />
            {isVQ && <Typography sx={{display: {xs: 'none', sm: 'block'}, fontSize: 11, letterSpacing: ".15em", fontFamily: "Georgia, serif"}}>VIRGIN QUEEN</Typography>}
            {isIE && <Typography sx={{display: {xs: 'none', sm: 'block'}, fontSize: 11, letterSpacing: ".15em", fontFamily: "Georgia, serif"}}>IMPERIAL ELEGY</Typography>}
        </Toolbar>
    </AppBar>
        <MUIDrawer open={open} anchor={"left"} onClose={handleClose}>
            <Box
                component="nav"
                aria-label={drawer.navigation}
                sx={{
                    width: 280,
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    overflowY: "auto",
                    bgcolor: "background.paper",
                    pt: "env(safe-area-inset-top, 0px)",
                    pb: "calc(8px + env(safe-area-inset-bottom, 0px))",
                    pl: "env(safe-area-inset-left, 0px)",
                }}
            >
                {navGroups.map((group, index) => (
                    <React.Fragment key={group.key}>
                        {index > 0 && <Divider/>}
                        <List
                            dense
                            subheader={
                                <ListSubheader
                                    component="div"
                                    disableSticky
                                    sx={{
                                        bgcolor: "background.paper",
                                        color: "text.primary",
                                        fontWeight: 700,
                                        fontSize: "0.78rem",
                                        letterSpacing: ".08em",
                                        textTransform: "uppercase",
                                        pt: 1.5,
                                    }}
                                >
                                    {group.title}
                                </ListSubheader>
                            }
                        >
                            {group.items.map(item => (
                                <ListItem key={item.to} disablePadding>
                                    <ListItemButton
                                        component={Link}
                                        to={item.to}
                                        selected={pathname === item.to}
                                        onClick={handleClose}
                                        sx={{mx: 1, borderRadius: 1}}
                                    >
                                        <ListItemText primary={item.label}/>
                                    </ListItemButton>
                                </ListItem>
                            ))}
                        </List>
                    </React.Fragment>
                ))}
                <Divider/>
                <List dense>
                    <ListItem disablePadding>
                        <ListItemButton
                            component={Link}
                            to={`/match-stats?player=${encodeURIComponent(playerName.trim())}`}
                            disabled={!playerName.trim()}
                            onClick={handleClose}
                            sx={{mx: 1, borderRadius: 1}}
                        >
                            <ListItemText primary={`${drawer.quickReplay}（${playerName.trim() || drawer.playerNameUnset}）`}/>
                        </ListItemButton>
                    </ListItem>
                </List>
                <BuildInfo label={drawer.buildInfo}/>
            </Box>
        </MUIDrawer>
    </React.Fragment>
}

export default DrawerAppBar;
