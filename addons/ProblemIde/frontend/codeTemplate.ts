/**
 * 代码模板解析。
 *
 * 模板优先取用户自己的 codeTemplate（站点设置里的“默认代码模板”）；
 * 用户没配置时退回各语言的内置最小框架，避免编辑器打开是一片空白。
 */

/** 各语言内置的最小可运行框架（键为语言前缀，与 codeLang 的 `cc.cc14` 这类写法对齐） */
export const DEFAULT_CODE_TEMPLATES: Record<string, string> = {
    cc: [
        '#include <iostream>',
        'using namespace std;',
        '',
        'int main() {',
        '    ',
        '    return 0;',
        '}',
        '',
    ].join('\n'),
    c: [
        '#include <stdio.h>',
        '',
        'int main() {',
        '    ',
        '    return 0;',
        '}',
        '',
    ].join('\n'),
    py: [
        'def main():',
        '    ',
        '',
        '',
        'if __name__ == "__main__":',
        '    main()',
        '',
    ].join('\n'),
    java: [
        'import java.util.*;',
        '',
        'public class Main {',
        '    public static void main(String[] args) {',
        '        ',
        '    }',
        '}',
        '',
    ].join('\n'),
    kt: [
        'fun main() {',
        '    ',
        '}',
        '',
    ].join('\n'),
    go: [
        'package main',
        '',
        'import "fmt"',
        '',
        'func main() {',
        '    ',
        '}',
        '',
    ].join('\n'),
    rs: [
        'use std::io;',
        '',
        'fn main() {',
        '    ',
        '}',
        '',
    ].join('\n'),
    pas: [
        'program main;',
        'begin',
        '    ',
        'end.',
        '',
    ].join('\n'),
    php: [
        '<?php',
        '',
        '',
    ].join('\n'),
    hs: [
        'main :: IO ()',
        'main = do',
        '    ',
        '',
    ].join('\n'),
};

/** 按语言取内置默认框架；未知语言返回空串 */
export function getDefaultCodeTemplate(lang: string): string {
    const prefix = (lang || '').split('.')[0].toLowerCase();
    if (DEFAULT_CODE_TEMPLATES[prefix]) return DEFAULT_CODE_TEMPLATES[prefix];
    if (prefix.startsWith('bash') || prefix === 'sh') return '';
    return '';
}

/**
 * 从用户的自定义模板里找出该语言的模板。
 * 支持精确键（`cc.cc14`）与语言前缀（`cc` / `cc.cc14o2`）匹配。
 */
export function resolveUserCodeTemplateString(lang: string, tpl: Record<string, string> | string): string | null {
    if (typeof tpl === 'string') return tpl;
    if (tpl[lang]) return tpl[lang];
    const prefix = lang.split('.')[0];
    for (const [k, v] of Object.entries(tpl)) {
        if (k === prefix || k.startsWith(`${prefix}.`)) return v;
    }
    return null;
}

/**
 * 解析某语言的初始代码：
 * 用户模板 → 内置默认框架。都不存在时返回空串。
 */
export function resolveInitialCode(lang: string, tpl?: Record<string, string> | string | null): string {
    if (tpl) {
        const userTpl = resolveUserCodeTemplateString(lang, tpl);
        if (userTpl) return userTpl;
    }
    return getDefaultCodeTemplate(lang);
}
