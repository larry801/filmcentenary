import React from "react";

import {Client} from "boardgame.io/react";
import {FilmCentenaryGame} from "../../Game";
import {FilmCentenaryBoard} from "../board";
import Grid from "@mui/material/Grid"

const FilmClient3pSingle = Client(
    {
        numPlayers: 3,
        game: FilmCentenaryGame,
        board: FilmCentenaryBoard,
        debug: false,
    })

const SinglePlayer3p = () => <Grid container>
    <Grid> <FilmClient3pSingle playerID='0'/></Grid>
</Grid>

export default SinglePlayer3p;
