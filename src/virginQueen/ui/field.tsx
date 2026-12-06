import React from "react";
import {cx} from "./cx";
import {sxToStyle} from "./sx";

/**
 * MUI-shaped form primitives, implemented as native elements.
 *
 * The panels were written against `FormControl`/`InputLabel`/`Select`/
 * `MenuItem`; keeping those names (and their `labelId`/`inputProps` contract)
 * lets the view layer swap its imports without touching dozens of call sites,
 * while the DOM stays a plain `<div><span/><select><option/></select></div>`.
 * The accessible name still comes from `aria-labelledby`, so selectors such as
 * `[aria-labelledby="vq-diplo"]` keep matching.
 */

export interface FormControlProps extends React.HTMLAttributes<HTMLDivElement> {
    size?: "small" | "medium";
    fullWidth?: boolean;
    /** MUI carries disabled on the control; here the inner select owns it. */
    disabled?: boolean;
    sx?: Record<string, unknown>;
}

export const FormControl = ({size: _size, fullWidth, disabled, sx, className, style, children, ...rest}: FormControlProps) => (
    <div {...rest} style={{...sxToStyle(sx), ...style}} aria-disabled={disabled}
        className={cx("vq-field", fullWidth && "vq-field--block", disabled === true && "vq-field--disabled", className)}>{children}</div>
);

export interface InputLabelProps extends React.HTMLAttributes<HTMLSpanElement> {
    id?: string;
    /** Present for MUI parity; the label is associated through aria-labelledby. */
    htmlFor?: string;
    shrink?: boolean;
}

/** Rendered as a `<span>` so `Select`'s `aria-labelledby` can point at it. */
export const InputLabel = ({id, htmlFor: _htmlFor, shrink: _shrink, className, children, ...rest}: InputLabelProps) => (
    <span {...rest} id={id} className={cx("vq-field__label", className)}>{children}</span>
);

export interface MenuItemProps extends React.OptionHTMLAttributes<HTMLOptionElement> {
    value?: string | number;
}

export const MenuItem = ({value = "", className, children, ...rest}: MenuItemProps) => (
    <option {...rest} value={value} className={className}>{children}</option>
);

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "size"> {
    value?: string | number;
    onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
    /** Name of the `InputLabel` that labels this control. */
    labelId?: string;
    /** Shown by MUI's floating label; used here only when there is no labelId. */
    label?: string;
    size?: "small" | "medium";
    fullWidth?: boolean;
    /** MUI's `inputProps` escape hatch — `aria-label` is the one in use. */
    inputProps?: {"aria-label"?: string} & Record<string, unknown>;
    /** Kept for parity; a native select already renders the chosen option's text. */
    renderValue?: (value: string) => React.ReactNode;
    displayEmpty?: boolean;
    sx?: Record<string, unknown>;
}

export const Select = ({labelId, label, size: _size, fullWidth: _fullWidth, inputProps, renderValue: _renderValue,
    displayEmpty: _displayEmpty, sx, className, style, children, ...rest}: SelectProps) => {
    const style2 = {...sxToStyle(sx), ...style};
    return <select {...rest} {...inputProps}
        aria-labelledby={labelId ?? rest["aria-labelledby"]}
        aria-label={inputProps?.["aria-label"] ?? (labelId === undefined ? label : undefined)}
        className={cx("vq-select", className)}
        style={Object.keys(style2).length > 0 ? style2 : undefined}>
        {children}
    </select>;
};

export interface TextFieldProps {
    value: string;
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
    label?: string;
    placeholder?: string;
    helperText?: React.ReactNode;
    size?: "small" | "medium";
    fullWidth?: boolean;
    multiline?: boolean;
    rows?: number;
    /** MUI's `slotProps={{htmlInput: {...}}}` subset used for `maxLength`. */
    slotProps?: {htmlInput?: {maxLength?: number}};
    disabled?: boolean;
    className?: string;
    sx?: Record<string, unknown>;
}

export const TextField = ({value, onChange, label, placeholder, helperText, size: _size, fullWidth,
    multiline, rows, slotProps, disabled, className, sx}: TextFieldProps) => {
    const id = React.useId();
    const shared = {id, className: "vq-input", value, disabled, "aria-label": label,
        maxLength: slotProps?.htmlInput?.maxLength};
    return <div className={cx("vq-field", fullWidth && "vq-field--block", className)} style={sxToStyle(sx)}>
        {label !== undefined && <label htmlFor={id} className="vq-field__label">{label}</label>}
        {multiline === true
            ? <textarea {...shared} rows={rows ?? 2} className="vq-input vq-textarea" onChange={onChange}/>
            : <input {...shared} placeholder={placeholder} onChange={onChange}/>}
        {helperText !== undefined && <span className="vq-field__hint">{helperText}</span>}
    </div>;
};

export interface TooltipProps {
    title: React.ReactNode;
    children: React.ReactNode;
}

/** A `title` on a wrapper span: enough for the disabled-button hints the board shows. */
export const Tooltip = ({title, children}: TooltipProps) =>
    <span className="vq-tip" title={typeof title === "string" ? title : undefined}>{children}</span>;
