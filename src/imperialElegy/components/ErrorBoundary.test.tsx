import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {IEBoardBoundary, IEErrorPanel} from "./ErrorBoundary";
import {bi} from "./boardHelpers";

describe("the board's error boundary", () => {
  test("draws its children while nothing has failed", () => {
    const html = renderToStaticMarkup(
      <IEBoardBoundary locale="zh_CN"><span data-testid="ok">棋盘</span></IEBoardBoundary>,
    );
    expect(html).toContain('data-testid="ok"');
    expect(html).not.toContain("ie-board-error");
  });

  test("a caught render error becomes the localized panel, never a stack", () => {
    // Error boundaries are a client-side mechanism: the server renderer does
    // not run them, and this suite runs without a DOM.  Drive the boundary the
    // way React would — its state hook, then its render.
    const boundary = new IEBoardBoundary({
      locale: "zh_CN",
      children: <span>棋盘</span>,
    });
    boundary.state = IEBoardBoundary.getDerivedStateFromError();

    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    let html: string;
    try {
      boundary.componentDidCatch(new Error("render boom"), {componentStack: "at Explodes"} as React.ErrorInfo);
      html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    } finally {
      spy.mockRestore();
    }

    expect(html).toContain('data-testid="ie-board-error"');
    expect(html).toContain("棋盘渲染出错");
    expect(html).toContain('data-testid="ie-board-reload"');
    expect(html).toContain('data-testid="ie-board-home"');
    // The details belong in the console, not in the player's page.
    expect(html).not.toContain("render boom");
    expect(html).not.toContain("Error:");
    expect(html).not.toContain("at Explodes");
  });

  test("the panel speaks the board's language", () => {
    for (const locale of ["en", "zh_CN"] as const) {
      const html = renderToStaticMarkup(<IEErrorPanel locale={locale}/>);
      expect(html).toContain(`data-locale="${locale}"`);
      expect(html).toContain(bi(locale, "The board could not be drawn", "棋盘渲染出错"));
      expect(html).toContain(bi(locale, "Reload", "重新载入"));
      expect(html).toContain(bi(locale, "Back to the home page", "返回主页"));
      expect(html).toContain('href="/"');
    }
  });

  test("the reload button uses the host's callback when one is given", () => {
    const onReload = jest.fn();
    // `renderToStaticMarkup` does not dispatch events, so the handler is read
    // from the element the panel built: the contract is a plain button.
    const element = IEErrorPanel({locale: "en", onReload});
    expect(React.isValidElement(element)).toBe(true);
    const props = (element as React.ReactElement<{children: React.ReactNode}>).props;
    const card = React.Children.toArray(props.children)[0] as React.ReactElement<{children: React.ReactNode}>;
    const actions = React.Children.toArray(card.props.children).find(
      (child) => React.isValidElement(child) && (child as React.ReactElement<{className?: string}>).props.className === "ie-board-error-actions",
    ) as React.ReactElement<{children: React.ReactNode}>;
    const button = React.Children.toArray(actions.props.children)[0] as React.ReactElement<{onClick: () => void}>;
    button.props.onClick();
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
