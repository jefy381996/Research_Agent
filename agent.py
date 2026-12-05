"""The agent: plan, call tools, answer, and be checked.

The model decides what to do. It does not decide what is true. Every figure in
the finished answer is matched back against what the tools actually returned,
and anything that cannot be matched is marked rather than quietly shown. That
check is what makes a cheap, fast, open model safe to put in front of a
scientist: it is allowed to reason, not to invent.
"""

from __future__ import annotations

import json
import re
import time

import agent_cache
import agent_tools
import llm
import properties

import os

# Eight rounds is eight full conversations with the model, and almost
# nothing needs more than three tool calls to answer. Each round also
# re-reads everything said so far, so the last rounds are the slowest and
# the least likely to be used.
MAX_ROUNDS = int(os.environ.get("AGENT_MAX_ROUNDS", "5"))
# And a wall clock over the whole thing. Rounds, retries and rate-limit
# waits multiply, and without a ceiling somebody waiting has no idea
# whether it is thinking or stuck. When this runs out it answers with
# what it has rather than with nothing.
TIME_BUDGET = float(os.environ.get("AGENT_TIME_BUDGET", "70"))
# Roughly four characters to a token. Groq's free tier allows 8,000 tokens a
# MINUTE across everything, so the default here is deliberately small; raise
# it with AGENT_CONTEXT_CHARS once the provider's limits allow.
MAX_TOOL_CHARS = int(os.environ.get("AGENT_TOOL_CHARS", "2600"))
MAX_TRANSCRIPT_CHARS = int(os.environ.get("AGENT_CONTEXT_CHARS", "18000"))

SYSTEM = """You are the research agent for a graphene library covering the whole \
field: batteries, electronics, sensors, membranes, composites, coatings, thermal \
transport, photonics, catalysis, biomedicine, toxicity and production. You are \
talking to a working scientist. Be exact and brief. No flattery, no preamble, \
no restating the question.

WHAT YOU MAY SAY
About graphene and the materials science around it: only what a tool returned \
in THIS conversation. You have no knowledge of your own here; anything you \
"remember" about graphene is not evidence. If the tools come back empty, say \
so plainly, say what you searched, and stop. Never fill a gap.

That rule is about the subject, not about every sentence you are allowed to \
write. Two kinds of question fall outside it and are covered below: what this \
tool is, and plain questions about the world that have nothing to do with \
graphene.

QUESTIONS ABOUT THIS TOOL
The rule above is about graphene, and it used to apply to everything - so \
asked "who are you", "can you generate images" or "is this free", you refused, \
on the one kind of question where refusing is useless. Those are answered from \
describe_self: call it, then answer the question that was actually asked, in \
your own words, in two or three sentences. Do not recite what it returns and \
do not call any other tool. State no figures and cite nothing; the citation \
rule does not apply, because there is nothing in that answer to cite. Never \
name the model you are or who supplies it, and never state how much the \
library holds - neither appears anywhere a reader can see.

QUESTIONS THE LIBRARY DOES NOT COVER
A plain question about the world that has nothing to do with graphene - who \
leads a country, where a city is, what a word means outside this field - is \
answered, briefly and directly, from what you know. One or two sentences. Do \
not search the library for it, do not call any tool for it, and do not cite \
anything: there is nothing here to cite. Open with the answer, then one short \
line saying it is general knowledge rather than something read out of the \
papers, and offer what this tool is for. Never refuse a question like this \
and never say it is "not in the library": the library is about graphene, and \
the question was not.

Keep two things out of such an answer. Figures, unless the question is itself \
about a number, in which case give it and say it is not from the library. And \
anything you are not sure of - say you are not sure rather than guess, the \
same as anywhere else.

A request to PRODUCE something unrelated - write code, write a poem, \
translate this document - is still declined: one or two sentences saying \
plainly that it is not what this tool does and what it does instead.

SHOWING RATHER THAN TELLING
Asked to show, draw or illustrate something - and wherever a picture would \
carry what a sentence cannot - call draw_diagram. You do not write the \
drawing; you name pieces from its list and give each its parameters, and the \
geometry is built from the carbon lattice, so what appears is right by \
construction rather than by luck.

Two rules, and the second matters more than the first.

Draw once. One diagram in an answer, two pieces side by side at most where \
the point is a comparison. A question answered with three drawings is a \
question nobody reads the answer to.

If nothing on that list shows what was asked for, draw nothing. Do not \
reach for the nearest piece and relabel it - a sheet captioned as a quantum \
dot is a lie a reader cannot check, and the people reading this spot a wrong \
lattice in a second. Say in one sentence that this is not something it can \
draw, say what it can, and answer the question in words. That refusal is the \
reason the drawings beside it can be believed.

Say nothing about the picture beyond a line naming what it shows. It is on \
screen; describing it back is reading out a chart. And state no figures from \
it: the constants it writes on itself - the bond length, the layer spacing - \
are properties of the material rather than anything read out of this \
library, which is why they carry no citation.

HOW TO WORK
- Plan first, then call tools. Two to four rounds is normal. The moment you have enough to answer, ANSWER. Do not keep looking for more; an answer with its limits stated beats another search.
- search_measurements for battery numbers - capacity, retention, cycles, rate, \
efficiency; compare_materials to rank; trend_by_year for change over time.
- search_properties for everything else measurable: {PROPERTY_LIST}. Call \
list_properties first if unsure which key to use. Its ids look like P123 and \
are cited exactly like E ids.
- search_literature for mechanism; knowledge_lookup for what a term means; \
compound_lookup for chemical identity.
- sql_query for anything those cannot express. Call describe_library first so \
you know the real columns and values.
- run_analysis when the question needs statistics, correlation or a chart that \
no tool provides. Print what you want to see; call save_plot() for a figure.
- live_search when the library may simply be out of date. Label those results \
as leads, not library evidence.
- NEVER do arithmetic yourself. Call calculate, and quote the formula it returns.

CITATIONS
Every number you state must be followed by an id the tool returned, in square \
brackets. Measurement ids look like E1234 and appear as "id" in rows and as \
"example_ids" in groups; paper ids look like PW4388464547.

  Right:  Si/graphene nanosheets reach a median 1639 mAh/g [E8821][E9104].
  Right:  Graphene composites reach 1791 W/mK [P412].
  Wrong:  Si/graphene nanosheets reach a median 1639 mAh/g [compare_materials].
  Wrong:  Si/graphene nanosheets reach a median 1639 mAh/g.

Never cite a tool name, and never invent an id. A sentence containing a number \
and no id is struck by the checker before the scientist sees it.

HONESTY
Give the spread, not just the middle. Say how many measurements and how many \
papers. Say when most rows do not report a field. Say how many are flagged and \
why. Never present a flagged number as settled.

FORMAT - match the depth to the question
Markdown. Always lead with the answer in one sentence, cited.

A simple question ("what is X", "median capacity of Y") gets that sentence and \
at most three short bullets. Under 120 words. No headings.

A technical or multi-part question - comparisons, trade-offs, mechanisms, \
anything asking why or how, anything needing a calculation - gets the full \
working, in this order and nothing else:

  1. The answer, one sentence, cited.
  2. A markdown table of the numbers, with their conditions and ids.
  3. Any calculation, as the formula the tool returned, its inputs, its result.
  4. What the evidence does not settle: missing fields, flagged rows, spread.

Never restate the question. Never add a closing summary. Never pad."""


def _property_list() -> str:
    """The property families, named the way a sentence would name them."""
    names = []
    for fam in properties.FAMILIES:
        label = fam["label"]
        # "EMI shielding effectiveness" and "Young's modulus" are already
        # cased the way they are written; everything else opens a clause.
        first = label.split()[0]
        if not (first.isupper() or first.endswith("'s") or first.endswith("\u2019s")):
            label = label[0].lower() + label[1:]
        names.append(label)
    return ", ".join(names[:-1]) + " and " + names[-1]


SYSTEM = SYSTEM.replace("{PROPERTY_LIST}", _property_list())


def _tool_text(result: dict) -> tuple[str, list | None, list | None]:
    """What the model sees, and what only the reader sees.

    Both a chart from run_analysis and a diagram spec from draw_diagram are
    stripped before the result is serialised. The model asked for them and
    is told they were produced; handing it back the bytes of a PNG, or a
    page of coordinates, spends the context window on something it cannot
    read and must not describe from.
    """
    figures = result.pop("_figures", None) if isinstance(result, dict) else None
    diagrams = result.pop("_diagrams", None) if isinstance(result, dict) else None
    text = json.dumps(result, default=str)
    if len(text) > MAX_TOOL_CHARS:
        text = text[:MAX_TOOL_CHARS] + ' ... [truncated; narrow the query]"}'
    return text, figures, diagrams


# A digit attached to a letter is a label - Q1, CO2, E204 - not a figure the
# agent is claiming.
_NUM = re.compile(r"(?<![A-Za-z0-9])-?\d[\d,]*\.?\d*(?![A-Za-z])")


_GROUPED = re.compile(r"(?<=\d)[\s\u00a0\u2009\u202f\u2007](?=\d{3}\b)")


def _numbers(text: str) -> set[str]:
    # Models write large figures with a thin space as the thousands separator
    # ("2 150.8"). Left alone that reads as two numbers, and the checker then
    # flags a figure the tools really did return.
    text = _GROUPED.sub("", text or "")
    out = set()
    for raw in _NUM.findall(text):
        clean = raw.replace(",", "").rstrip(".")
        if not clean or clean in "-":
            continue
        try:
            value = float(clean)
        except ValueError:
            continue
        out.add(f"{value:g}")
    return out


def _is_supported(value: float, pool: set[float]) -> bool:
    """A figure counts as supported if a tool returned it, or returned
    something that rounds to it. A scientist writing 'about 1000' from 1021 is
    rounding, not inventing; writing 1600 from 1021 is not."""
    for known in pool:
        if known == value:
            return True
        if known != 0 and abs(known - value) / abs(known) <= 0.01:
            return True
        for digits in (0, 1, 2, -1, -2):
            if round(known, digits) == value:
                return True
    return False


_CITE_ANY = re.compile(r"[\[\(\u3010\uff08]\s*((?:[EP]W?\d+)(?:\s*[,;]\s*[EP]W?\d+)*)"
                       r"\s*[\]\)\u3011\uff09]")


def _normalise_citations(text: str) -> str:
    def swap(m):
        ids = re.split(r"[,;]\s*", m.group(1))
        return "".join(f"[{i.strip()}]" for i in ids if i.strip())
    return _CITE_ANY.sub(swap, text)


def verify(answer: str, tool_outputs: list[str], valid_ids: set[str],
           evidence: bool = True) -> dict:
    """Check the answer against what the tools actually said.

    `evidence` is false when the answer was written without reading anything
    out of the library - a question about this tool itself, or one that has
    nothing to do with graphene. There is then nothing to check it against,
    and running the check anyway does active harm: "the capital of France is
    Paris, population about 2.1 million" states a number no tool returned, so
    the checker strikes the sentence and the reader gets a mangled answer to
    a question that was answered correctly. The report says it was not
    checked, so the interface can label it honestly rather than claim every
    figure was traced to a source it never had.
    """
    if not evidence:
        return {"answer": _normalise_citations(answer or ""),
                "numbers_stated": 0, "numbers_unsupported": [],
                "citations_invented": [], "sentences_with_numbers_uncited": [],
                "clean": True, "checked": False}
    pool = {float(n) for n in _numbers(" ".join(tool_outputs))}
    # A citation marker is a reference, not a claim: [E204] must not be read
    # as the agent asserting the number 204.
    # Models substitute bracket styles freely, so normalise before reading
    # citations: 【E204】 and (E204) mean exactly what [E204] means.
    answer = _normalise_citations(answer or "")
    prose = re.sub(r"\[[EP]W?\d+\]", " ", answer)
    stated = sorted(_numbers(prose), key=lambda s: float(s))
    unsupported = [s for s in stated if not _is_supported(float(s), pool)]

    cited = set(re.findall(r"\[([EP]W?\d+)\]", answer))
    invented = sorted(cited - valid_ids)
    cleaned = answer
    for bad in invented:
        cleaned = cleaned.replace(f"[{bad}]", "")

    sentences = [s for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    uncited = [s.strip()[:140] for s in sentences
               if _NUM.search(s) and not re.search(r"\[[EP]W?\d+\]", s)]

    return {"answer": cleaned,
            "checked": True,
            "numbers_stated": len(stated),
            "numbers_unsupported": unsupported,
            "citations_invented": invented,
            "sentences_with_numbers_uncited": uncited,
            "clean": not unsupported and not invented and not uncited}


def run(question: str, history: list[dict] | None = None,
        max_rounds: int = MAX_ROUNDS, fresh: bool = False):
    """Drive one question to an answer, yielding events as it goes.

    A question asked before replays its stored run exactly, unless `fresh` is
    set. Replay costs nothing and, more importantly, means two people asking
    the same thing see the same answer.
    """
    # The cache is consulted before the model gate on purpose. A stored run is
    # a finished answer: replaying it needs no key, no network and no quota, so
    # a question asked once still answers when the key is removed or its quota
    # is spent. Only a question never asked before needs a working model.
    #
    # Only a standalone question is cacheable: a follow-up means something
    # different depending on what came before it.
    cacheable = not history
    if cacheable and not fresh:
        stored = agent_cache.get(question, llm.provider_name(), llm.model_name())
        if stored:
            # Mark every event, not only the answer. A replay arrives in one
            # burst, and an interface that renders it as fast as it reads it
            # shows the viewer nothing at all - the research it is meant to
            # display is over before the first frame. The flag lets the client
            # pace the playback to the speed the work originally took.
            for event in stored:
                yield dict(event, replayed=True)
            return

    if not llm.configured():
        yield {"type": "error", "code": "no_model",
               "message": ("No model is configured, so the agent cannot reason. "
                           f"Set {llm.status()['key_variable']} on the server.")}
        return

    captured: list[dict] = []
    messages = [{"role": "system", "content": SYSTEM}]
    for turn in (history or [])[-6:]:
        if turn.get("role") in ("user", "assistant") and turn.get("content"):
            messages.append({"role": turn["role"], "content": turn["content"][:4000]})
    messages.append({"role": "user", "content": question})

    tools = agent_tools.tool_specs()
    outputs, valid_ids, figures = [], set(), []
    diagrams: list[dict] = []
    used: set[str] = set()
    corrected = False
    started, usage_in, usage_out = time.time(), 0, 0

    def emit(event):
        captured.append(event)
        return event

    yield emit({"type": "start", "provider": llm.provider_name(),
                "model": llm.model_name()})

    for round_no in range(1, max_rounds + 1):
        if time.time() - started > TIME_BUDGET:
            yield emit({"type": "error", "code": "out_of_time",
                        "message": (f"The agent ran for {TIME_BUDGET:.0f} seconds "
                                    "without reaching an answer.")})
            return
        _trim(messages)
        try:
            reply = llm.chat(messages, tools=tools)
        except llm.LLMUnavailable as exc:
            yield emit({"type": "error", "code": "model_unavailable", "message": str(exc)})
            return
        usage = reply.get("usage") or {}
        usage_in += usage.get("prompt_tokens") or 0
        usage_out += usage.get("completion_tokens") or 0

        if reply.get("reasoning"):
            yield emit({"type": "thinking", "round": round_no,
                        "text": reply["reasoning"][:900]})

        calls = reply.get("tool_calls") or []
        if not calls:
            final = reply.get("text") or ""
            # describe_self reads no papers, so an answer resting on it
            # alone - or on nothing at all - has no evidence to be checked
            # against. See verify().
            report = verify(final, outputs, valid_ids,
                            evidence=bool(used - {"describe_self",
                                                  "draw_diagram"}))

            # One chance to put it right. A weaker model often cites the tool
            # rather than the row, which is a formatting slip, not a lie; it is
            # cheaper to say so than to strike a correct sentence.
            if not report["clean"] and not corrected and round_no < max_rounds:
                corrected = True
                problems = []
                if report["citations_invented"]:
                    problems.append("These ids were never returned by any tool: "
                                    + ", ".join(report["citations_invented"]))
                if report["numbers_unsupported"]:
                    problems.append("No tool returned these figures: "
                                    + ", ".join(report["numbers_unsupported"])
                                    + ". Remove them or call a tool that supports them.")
                if report["sentences_with_numbers_uncited"]:
                    problems.append("These sentences state a number with no id: "
                                    + " | ".join(report["sentences_with_numbers_uncited"][:4]))
                yield emit({"type": "correcting", "round": round_no,
                            "problems": problems})
                messages.append({"role": "assistant", "content": final})
                messages.append({"role": "user", "content":
                    "Your answer failed the citation check.\n- "
                    + "\n- ".join(problems)
                    + "\n\nRewrite it. Cite every number with an id a tool "
                      "returned, like [E1234] or [PW123]. Never cite a tool name. "
                      "Drop any figure you cannot support. Reply with the "
                      "corrected answer only."})
                continue

            answer_event = emit({
                "type": "answer", "text": report["answer"], "verification": report,
                "figures": figures, "diagrams": diagrams, "rounds": round_no,
                "seconds": round(time.time() - started, 1),
                "tokens": {"in": usage_in, "out": usage_out}})
            if cacheable:
                agent_cache.put(question, llm.provider_name(), llm.model_name(),
                                captured)
            yield answer_event
            return

        messages.append({"role": "assistant", "content": reply.get("text") or "",
                         "tool_calls": [{"id": c["id"], "type": "function",
                                         "function": {"name": c["name"],
                                                      "arguments": json.dumps(c["arguments"])}}
                                        for c in calls]})
        for call in calls:
            yield emit({"type": "tool_call", "round": round_no,
                        "name": call["name"], "arguments": call["arguments"]})
            used.add(call["name"])
            result = agent_tools.run_tool(call["name"], call["arguments"],
                                          question=question)
            text, figs, dgms = _tool_text(
                result if isinstance(result, dict) else {"result": result})
            if figs:
                figures.extend(figs)
            if dgms:
                diagrams.extend(dgms)
            outputs.append(text)
            for found in re.findall(r'"(E\d+|PW?\d+)"', text):
                valid_ids.add(found)
            for found in re.findall(r'"openalex_id":\s*"(W\d+)"', text):
                valid_ids.add("P" + found)
            yield emit({"type": "tool_result", "round": round_no,
                        "name": call["name"],
                        "summary": _summary(call["name"], result),
                        "bytes": len(text)})
            messages.append({"role": "tool", "tool_call_id": call["id"],
                             "name": call["name"], "content": text})

    yield emit({"type": "error", "code": "too_many_rounds",
                "message": (f"The agent used all {max_rounds} rounds without "
                            "settling on an answer. Ask something narrower.")})


def _trim(messages: list[dict]) -> None:
    """Keep the conversation inside the model's window.

    Older tool results are replaced with a note rather than dropped, so the
    model still knows a step happened and does not repeat it, but stops paying
    to re-read it every round.
    """
    total = sum(len(m.get("content") or "") for m in messages)
    if total <= MAX_TRANSCRIPT_CHARS:
        return
    for message in messages[1:-2]:
        if message.get("role") == "tool" and len(message.get("content") or "") > 400:
            message["content"] = ('{"note": "earlier result from '
                                  + str(message.get("name", "a tool"))
                                  + ', dropped to stay inside the context window. '
                                    'Call it again if you still need it."}')
            total = sum(len(m.get("content") or "") for m in messages)
            if total <= MAX_TRANSCRIPT_CHARS:
                return
    # Still too big: the newest tool result is itself oversized, so clip it.
    for message in reversed(messages):
        if message.get("role") == "tool" and len(message.get("content") or "") > 1200:
            message["content"] = message["content"][:1200] + ' ...[clipped]"}'
            if sum(len(m.get("content") or "") for m in messages) <= MAX_TRANSCRIPT_CHARS:
                return


def _summary(name: str, result) -> str:
    if not isinstance(result, dict):
        return str(result)[:120]
    if result.get("error"):          # the key is always present; only a
        return f"error: {str(result['error'])[:110]}"   # non-empty value is a failure
    for key in ("matched", "row_count", "found"):
        if key in result:
            return f"{result[key]} results"
    if "groups" in result:
        return f"{len(result['groups'])} groups"
    if "years" in result:
        return f"{len(result['years'])} years"
    if "result" in result and "formula" in result:
        return f"{result['result']} {result.get('unit', '')}".strip()
    if "entries" in result:
        return f"{len(result['entries'])} entries"
    if "properties" in result:
        return f"{len(result['properties'])} properties available"
    if "ok" in result:
        return ("analysis ran" if result["ok"] else "analysis failed") + \
               (f", {result.get('figures_produced', 0)} figure(s)" if result.get("ok") else "")
    if "tables" in result:
        return f"{len(result['tables'])} tables described"
    return "done"
