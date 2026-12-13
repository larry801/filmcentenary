import React from "react";
import i18n from "../../constant/i18n";
import {BoardProps} from "boardgame.io/react";
import {POWER_NAMES, VQGame, powerName, Power} from "../constant/general";
import {ownerOf} from "../ownership";
import {tutorialLesson, tutorialLessonInstruction, tutorialLessonTitle} from "../tutorial";
import {VqButton, VqText, VqStack, VqChip} from "../ui";

export const TutorialGuide = ({G, ctx, playerID}: Pick<BoardProps<VQGame>, "G" | "ctx" | "playerID">) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    const e = i18n.chain.vq.tutorial;
    const [expanded, setExpanded] = React.useState(false);
    const contentID = React.useId();
    if (G.scenario !== "tutorial") return null;
    const review = G.settlementReviews?.[0];
    if (review) {
        const next = Number(review.seats.find(seat => !review.confirmed.includes(seat))) + 1;
        return <div className="vq-guide">{vqLocale === "en"
            ? `Current action: P${next} · Check the dice and board changes. Propose corrections or confirm. Every affected seat must agree on the same revision.`
            : `当前操作：P${next} · 对照骰点和棋面，提出修正或确认。所有当事席位确认同一版本后继续。`}</div>;
    }
    const lesson = tutorialLesson(G, ctx.phase ?? "");
    const owner = lesson && ownerOf(G, lesson.power);
    const finished = ctx.gameover !== undefined;
    const steps = [e.step1, e.step2, e.step3];
    const step = ["cardDraw", "spring", "action"].indexOf(ctx.phase ?? "");
    // The stored sentence ends with a period; English needs a space before the
    // next sentence, Chinese does not.
    const sentenceGap = vqLocale === "en" ? " " : "";
    return <div className="vq-guide">
        <div className="vq-guide-title">{e.title}</div>
        <VqStack direction="row" spacing="sm" sx={{flexWrap: "wrap", mb: 1}}>
            {steps.map((label, index) => <VqChip key={label}
                tone={!finished && step === index ? "filled" : "outline"}>{`${index + 1}. ${label}`}</VqChip>)}
        </VqStack>
        <VqText variant="subtitle">{finished ? e.finished : lesson === undefined ? "" : tutorialLessonTitle(lesson, vqLocale)}</VqText>
        {!finished && lesson && <>
            <VqText variant="body" color={owner === playerID ? "primary" : "text.secondary"} sx={{my: 0.5}}>
                {`${e.currentOp}${i18n.chain.vq.punct.colon}P${Number(owner) + 1} · ${powerName(lesson.power, vqLocale)}${i18n.chain.vq.punct.period}`}
                {sentenceGap}{playerID === null ? e.spectator : owner === playerID
                    ? e.yourTurn : `${e.waitOther} P${Number(owner) + 1} ${e.tab}`}
            </VqText>
            <VqText variant="body">{tutorialLessonInstruction(lesson, vqLocale)}</VqText>
        </>}
        {finished && <VqText variant="body">{e.review}</VqText>}
        <VqButton small aria-expanded={expanded} aria-controls={contentID} sx={{px: 0}}
                onClick={() => setExpanded(!expanded)}>{expanded ? e.collapse : e.expand}</VqButton>
        {expanded && <VqStack id={contentID}>
            <VqText variant="body">{e.p1p2}</VqText>
            <VqText variant="caption" muted>
                {e.scope}
                {e.ottomanWin}
            </VqText>
        </VqStack>}
    </div>;
};
