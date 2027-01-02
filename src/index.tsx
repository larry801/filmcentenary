import React, {Suspense} from "react";
import {createRoot} from "react-dom/client";
import CssBaseline from "@mui/material/CssBaseline";
import CircularProgress from "@mui/material/CircularProgress";
import Box from "@mui/material/Box";
import {Navigate, Route, Routes, BrowserRouter} from "react-router-dom";
import DrawerAppBar from "./components/drawer-app-bar";
// Binds `i18n.use()` to a real React hook for the browser.  Must be imported
// before any component that calls it; the server bundle never loads it.
import "./constant/i18nReact";
import "./virginQueen/components/virgin-queen.css";
import VersionChecker from "./components/version-checker";

const Local4p = React.lazy(() => import("./components/single/4p"));
const Local3p = React.lazy(() => import("./components/single/3p"));
const Local2p = React.lazy(() => import("./components/single/2p"));
const MUICreateMatch = React.lazy(() => import("./components/create-match"));
const JoinPage = React.lazy(() => import("./components/join"));
const DenseTable = React.lazy(() => import("./components/card-table"));
const CardViewTable = React.lazy(() => import("./components/card-view-table"));
const SongJinnCardTable = React.lazy(() => import("./songJinn/components/card-table"));
const ImperialElegyCardTable = React.lazy(() => import("./imperialElegy/components/card-table"));
const VQCardTable = React.lazy(() => import("./virginQueen/components/card-table"));
const AboutPage = React.lazy(() => import("./components/about-page"));
const ManualPage = React.lazy(() => import("./components/manual-page"));
const MatchStatsPage = React.lazy(() => import("./components/match-stats"));
const MatchDataPage = React.lazy(() => import("./components/match-data"));
const HomePage = React.lazy(() => import("./components/home"));
const Lobby = React.lazy(() => import("./components/lobby"));
const Local = React.lazy(() => import("./songJinn/components/local"));
const LocalVirginQueen = React.lazy(() => import("./virginQueen/components/local"));
const LocalImperialElegy = React.lazy(() => import("./imperialElegy/components/local"));
const LocalImperialElegySolo = React.lazy(() => import("./imperialElegy/components/solo"));
const LocalImperialElegySoloMatch = React.lazy(() => import("./imperialElegy/components/soloMatch"));
const PrintedImperialElegy = React.lazy(() => import("./imperialElegy/components/PrintedBoardPage"));
// A table tool rather than a game: no nav entry, reachable by URL only.
const Flip7Counter = React.lazy(() => import("./flip7/components/counter"));

const RouteFallback = () => (
    <Box sx={{display: 'flex', justifyContent: 'center', p: 4}}>
        <CircularProgress/>
    </Box>
);

const rootElement = document.getElementById("root")!;

createRoot(rootElement).render(
    <BrowserRouter>
        <CssBaseline/>
        <VersionChecker/>
        <DrawerAppBar/>
        <Suspense fallback={<RouteFallback/>}>
            <Routes>
                <Route path="/lobby" element={<Lobby/>}/>
                <Route path="/" element={<HomePage/>}/>
                <Route path="/film" element={<MUICreateMatch gameName={"film"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/songJinn" element={<MUICreateMatch gameName={"songJinn"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/virginQueen" element={<MUICreateMatch gameName={"virginQueen"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/imperialElegy" element={<MUICreateMatch gameName={"imperialElegy"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/cards" element={<DenseTable/>}/>
                <Route path="/cards/album" element={<CardViewTable/>}/>
                <Route path="/cards/songJinn" element={<SongJinnCardTable/>}/>
                <Route path="/cards/imperialElegy" element={<ImperialElegyCardTable/>}/>
                <Route path="/cards/virginQueen" element={<VQCardTable/>}/>
                <Route path="/about" element={<AboutPage/>}/>
                <Route path="/manual" element={<ManualPage/>}/>
                <Route path="/flip7" element={<Flip7Counter/>}/>
                <Route path="/match-stats" element={<MatchStatsPage/>}/>
                <Route path="/match-data/:matchID" element={<MatchDataPage/>}/>
                <Route path="/join/film/:matchID/:player/:credential" element={<JoinPage gameName={"film"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/film/:matchID/:player" element={<JoinPage gameName={"film"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/songJinn/:matchID/:player/:credential" element={<JoinPage gameName={"songJinn"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/songJinn/:matchID/:player" element={<JoinPage gameName={"songJinn"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/virginQueen/:matchID/:player/:credential" element={<JoinPage gameName={"virginQueen"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/virginQueen/:matchID/:player" element={<JoinPage gameName={"virginQueen"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/imperialElegy/:matchID/:player/:credential" element={<JoinPage gameName={"imperialElegy"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/imperialElegy/:matchID/:player" element={<JoinPage gameName={"imperialElegy"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/:matchID/:player/:credential" element={<JoinPage gameName={"film"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/join/:matchID/:player" element={<JoinPage gameName={"film"} serverURL={`${window.location.protocol}//${window.location.host}`}/>}/>
                <Route path="/local" element={<Local/>}/>
                <Route path="/localVQ" element={<LocalVirginQueen/>}/>
                <Route path="/localVQ/tutorial" element={<LocalVirginQueen initialScenario="tutorial"/>}/>
                <Route path="/localIE/solo" element={<LocalImperialElegySolo/>}/>
                <Route path="/localIE/solo/play" element={<LocalImperialElegySoloMatch/>}/>
                <Route path="/localIE" element={<LocalImperialElegy/>}/>
                <Route path="/board/imperialElegy" element={<PrintedImperialElegy/>}/>
                <Route path="/local2p" element={<Local2p/>}/>
                <Route path="/local3p" element={<Local3p/>}/>
                <Route path="/local4p" element={<Local4p/>}/>
                <Route path="*" element={<Navigate replace to="/"/>}/>
            </Routes>
        </Suspense>
    </BrowserRouter>
);
