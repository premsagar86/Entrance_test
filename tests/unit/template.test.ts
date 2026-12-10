import { describe, expect, it } from "vitest";
import { parseTemplate } from "@/lib/parsers/template";

describe("parseTemplate", () => {
  it("parses questions, options, answer and explanation", () => {
    const qs = parseTemplate(`
1. What is 2 + 2?
A) 3
B) 4
C) 5
D) 6
Answer: B
Explanation: Basic addition.

Q2) Capital of France?
a. Berlin
b. Paris
c. Rome
Correct Answer: B
`);
    expect(qs).toHaveLength(2);
    expect(qs[0]).toMatchObject({ text: "What is 2 + 2?", options: ["3", "4", "5", "6"], correctOption: 1, explanation: "Basic addition." });
    expect(qs[1]).toMatchObject({ options: ["Berlin", "Paris", "Rome"], correctOption: 1 });
  });

  it("leaves the key null when missing, with lower confidence", () => {
    const [q] = parseTemplate("1. Pick one\nA) x\nB) y");
    expect(q.correctOption).toBeNull();
    expect(q.confidence).toBeLessThan(0.9);
  });

  it("ignores an answer letter outside the option range", () => {
    const [q] = parseTemplate("1. Pick\nA) x\nB) y\nAnswer: E");
    expect(q.correctOption).toBeNull();
  });

  it("joins wrapped lines", () => {
    const [q] = parseTemplate("1. A very long\nquestion text?\nA) first\nline two\nB) second\nAnswer: A");
    expect(q.text).toBe("A very long question text?");
    expect(q.options[0]).toBe("first line two");
  });

  it("keeps an unparseable question flagged instead of dropping it", () => {
    const [q] = parseTemplate("1. Question with no options at all");
    expect(q.confidence).toBeLessThan(0.5);
  });

  it("returns nothing for prose", () => {
    expect(parseTemplate("Just some paragraph of text.\nAnother line.")).toEqual([]);
  });

  it("extracts unnumbered inline Infosys inequality and conclusion questions", () => {
    const doc = `
Direction: Q(1 – 5)P & Q – P is neither smaller than nor equal to QP@Q – P is neither greater than nor equal to QP*Q – P is not smaller than QP$Q – P is not greater than QP%Q – P is neither greater than nor smaller than Q
Statements: – A*B, B$C, C%D, D&EConclusions: – a) A&C b) D&BA. Only conclusion 1 followsB. Only conclusion 2 followsC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
Statements: – A@B, B$C, C*D, D%EConclusions: – a) A&D b) C&AA. Only conclusion 1 followsB. Only conclusion 2 followsC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
Statements: – A%B, B*C, C@D, D&EConclusions: – a) C*A b) B@EA. Only conclusion 1 followsB. Only conclusion 2 followsC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
Statements: – M*N, N%O, O%A, A&BConclusions: – M&B b) N$AA. Only conclusion 1 followsB. Only conclusion 2 followsC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
Statements: – A@B, B%C, C*D, D%EConclusions: – a) A&E b) B*DA. Only conclusion 1 followsB. Only conclusion 2 followsC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
What should come in place of question mark in the expression P>Q ? R < T < S so as to make the expressions P>R and S>Q always true?a) =b) >c) <d) >=e) None of these
What should come in place of question mark in the expression A = B >C ? D< E = F so as to make the expression F>C always true?a) >b) =c) >=d) <=e) both b and d
Statements: P = S, P < Q, R <= Q, R<= TConclusions :  a) Q > S b) Q  =  Ta) Only one followb) Only two followc) Neither followsd) Both followe) Either follow
Statements: – A > N, K >= N, K > M, R > MConclusions: – a) M = N b) R >= Aa) Only one followb) Only two followc) Neither followsd) Both followe) Either followe) None of these
What should come in place of question mark to make B> D always true?A = B > C ? D <Ea) >b) <c) >=d) < =e) both a and c
Direction: In the following question assuming the given statements to be true, find which of the conclusion among given conclusions is/are definitely true and then give your answers accordingly.
Statement: R ≤ P ≤ Q; R ≥ S > T ≤ M = U
Conclusions:
I. Q >T
II. R ≥ M
A. Only I is True                                                        B. Only II is True
C. Both I and II are True                                        D. Either I or II is True
E. All of the above

Statement:     P < Q ≥ G; G ≥ I ≥ E; C ≤ P; C > U
Conclusions:
I. U>I
II. P≤E
A. Only I is True                                                        B. Only II is True
C. Both I and II are True                                        D. Neither I or II is True
E. All of the above
Q(13-17)
P & Q – P is neither smaller than nor equal to QP@Q – P is neither greater than nor equal to QP*Q – P is not smaller than QP$Q – P is not greater than QP%Q – P is neither greater than nor smaller than Q
A*B, B@C, C%D, D&EConclusion: 1.A&E  2.C&EA. Only conclusion 1 followB. Only conclusion 2 followC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
A%B, B*C, C@D, D%EConclusion: 1. A&C 2. A%CA. Only conclusion 1 followB. Only conclusion 2 followC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
A&B, B%C, C&D, D$EConclusion: 1. A&D 2.E*CA. Only conclusion 1 followB. Only conclusion 2 followC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
A@B, B*C, C%D, D*EConclusion: 1.B%E  2.A&BA. Only conclusion 1 followB. Only conclusion 2 followC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
P*Q, Q%R, R@S, S$TConclusion: 1.S&Q  2.P*TA. Only conclusion 1 followB. Only conclusion 2 followC. Either 1 or 2 followD. Both followE. Neither conclusion 1 nor 2 follow
What should be come in the place of question mark to make P always greater than R in the expression P>Q?R<=S=T.A.=B.>C.<D.<=E.Both a and b
What should be come in the place of question mark to make C >F always true in the expression A>B<C ? D>=E=F.A.=B.>C.<D.>=E.None of these
what should placed in the blank spaces in the expression A_B_C_D_E to make A>E and B > D always true.A.=, >, <, =B.=, <, <, =C.>, <,>, =D.=, >,>=, =E.None of these
What should come in the blank spaces in the expression P_Q_R_S_T to make the P < R always false.A.>, =, <, >B.=, <, =, >=C.>, <, =, >=D.<, =, <=, >E.None of these
What should come in place of question mark to make B>E always true in the expression A>B=C>=D ? E.A.<B.<=C.>D.=E.None of these
Statements: W = X; R < C; W ≤ R ; A ≥ B; B > XConclusions:I. A > WII. B > WIII. C > XIV. X ≤ RA. Only I is trueB. Only II is trueC. Only I and II are trueD. Only III and IV are trueE. All are true
Statements: T>O; S>R; S≤O; R≤F; U≤FConclusions:I. T>SII. O>RIII. F≥UIV. O≤UA. Only I, II and III are trueB. Only II is trueC. Only I, II and IV are trueD. Neither I nor II is trueE. None is true
Statements: B≤U, E≥U; E>V; L≤VConclusions:I. E≥BII. E≥LIII. U>VIV. B≤EA. Only I, II and III are trueB. Only II is trueC. Only I and IV are trueD. Neither I nor II is trueE. None is true
Statements: C<R; R≤N; N=M; M≥F; Q≥M; M<OConclusions:i. R≤Fii. C<Qiii. Q≤Miv. F<OA. Only I, II and III are trueB. Only II is trueC. Only II and IV are trueD. Neither I nor II is trueE. None is true
Statements: N≤Q; R>P; P=N; S>T; T≥RConclusions:I. S>NII. Q=PIII. P<QIV. T<PA. Only I is trueB. Only II is trueC. None is trueD. Either II or III and I are trueE. All are true
Statements: P ≥ Q; R > M; P ≥ O; Q ≥ R; N = QConclusions:I. R > OII. O > QIII. Q > MIV. N > PA. Only I is trueB. Only II is trueC. Either I or II trueD. Neither I nor II is trueE. Only III is true
Statements: A ≥ B; C = B; E > F; A ≤ D; B ≥ FConclusions:I. C < EII. D ≥ BIII. A ≥ FIV. E > DA. Only II is trueB. Only III is trueC. Either I or II trueD. II and III are trueE. I and II are true
Statements: P > Q; S ≥ U; Q ≤ T; R = S; R < TConclusions:I. P ≥ UII. U < TIII. S ≤ PIV. P < TA. Only I is trueB. Only II is trueC. Either I or II trueD. Neither I nor II is trueE. III and IV are true
`;
    const qs = parseTemplate(doc);
    expect(qs).toHaveLength(30);
    expect(qs.every((q) => q.confidence >= 0.5 && q.options.length >= 5)).toBe(true);
    expect(qs[0].text).toContain("[Direction:");
    expect(qs[0].options[0]).toBe("Only conclusion 1 follows");
    expect(qs[5].text).not.toContain("[Direction:");
    expect(qs[5].options).toEqual(["=", ">", "<", ">=", "None of these"]);
    expect(qs[7].text).toContain("Conclusions : a) Q > S b) Q = T");
    expect(qs[7].options[0]).toBe("Only one follow");
    expect(qs[10].options).toEqual(["Only I is True", "Only II is True", "Both I and II are True", "Either I or II is True", "All of the above"]);
    expect(qs[12].text).toContain("[Direction: P & Q");
    expect(qs[17].text).not.toContain("[Direction:");
    expect(qs[17].options).toEqual(["=", ">", "<", "<=", "Both a and b"]);
    expect(qs[19].options).toEqual(["=, >, <, =", "=, <, <, =", ">, <,>, =", "=, >,>=, =", "None of these"]);
  });

  it("extracts trailing ANSWER KEY table without polluting the last option", () => {
    const doc = `
APTITUDE PRACTICE TEST
20 Multiple-Choice Questions
Instructions: Choose the one correct option for each question.
1. A train travels 180 km in 3 hours. What is its average speed?
A. 40 km/h
B. 50 km/h
C. 60 km/h
D. 70 km/h
2. Find the HCF of 36 and 48.
A. 6
B. 8
C. 12
D. 16
ANSWER KEY
| Question | Answer | Question | Answer |
| 1 | C | 2 | C |
`;
    const qs = parseTemplate(doc);
    expect(qs).toHaveLength(2);
    expect(qs[0]).toMatchObject({ correctOption: 2, options: ["40 km/h", "50 km/h", "60 km/h", "70 km/h"], confidence: 0.95 });
    expect(qs[1]).toMatchObject({ correctOption: 2, options: ["6", "8", "12", "16"], confidence: 0.95 });

    // Also support cell-per-line tables extracted from Word (.docx)
    const docxStyle = `
1. Q one?
A. a1
B. b1
2. Q two?
A. a2
B. b2
ANSWER KEY
Question
Answer
1
B
2
A
`;
    const qsDocx = parseTemplate(docxStyle);
    expect(qsDocx[0].correctOption).toBe(1);
    expect(qsDocx[1].correctOption).toBe(0);
  });
});
