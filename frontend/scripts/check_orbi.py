"""Exercise Orbi in a local Vite or built UI. No real models or microphones."""

import argparse
import shutil
from pathlib import Path

from playwright.sync_api import Browser, expect, sync_playwright

FRONTEND = Path(__file__).resolve().parents[1]


def check_chat(browser: Browser, url: str) -> None:
    page = browser.new_page(service_workers="block")
    page.set_default_timeout(10000)
    # The same production UI receives controlled streams, including delayed
    # events. The fake recorder exposes track loss without permission prompts.
    page.add_init_script("""
      localStorage.setItem('openjarvis-analytics-choice-seen','true');
      localStorage.setItem('openjarvis-optin-seen','true');
      if(!localStorage.getItem('openjarvis-settings'))
        localStorage.setItem('openjarvis-settings',JSON.stringify({speechEnabled:true}));
      window.starts = 0;
      window.stops = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        if (++starts === 1) throw new Error('Denied');
        window.track = {stop(){stops++}};
        return {getTracks(){return [track]}};
      };
      window.MediaRecorder = class {
        start(){this.state='recording'}
        stop(){this.state='inactive'; this.onstop?.()}
      };
      const original = window.fetch;
      window.calls = 0;
      window.fetch = async (url, options) => {
        if(String(url).endsWith('/v1/chat/completions') ||
            String(url).endsWith('/api/research')){
          calls++;
          return new Response(new ReadableStream({
            start(controller) {
              window.push = s => controller.enqueue(new TextEncoder().encode(s));
              window.end = () => controller.close();
              options.signal.addEventListener('abort',()=>controller.error(options.signal.reason));
            }
          }));
        }
        return original(url, options);
      };
    """)
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    page.route(url + "/v1/**", lambda r: r.fulfill(json={}))
    page.route(url + "/api/**", lambda r: r.fulfill(json={}))
    page.route(url + "/health", lambda r: r.fulfill(json={"status": "ok"}))
    page.route(
        url + "/v1/models", lambda r: r.fulfill(json={"data": [{"id": "test-model"}]})
    )
    page.route(url + "/v1/speech/health", lambda r: r.fulfill(json={"available": True}))
    page.route(
        url + "/v1/approvals/pending",
        lambda r: r.fulfill(
            json={
                "actions": [
                    {
                        "id": "demo",
                        "action_type": "write_file",
                        "description": "Save a draft",
                        "tier": "low",
                        "created_at": "2026-01-01",
                        "payload": {"file": "draft.md"},
                    }
                ]
            }
        ),
    )
    page.goto(url)
    page.locator("#chat-composer").wait_for()
    expect(page.locator("[data-orbi]")).to_have_count(0)
    assert not any("/orbi/v1/" in request for request in requests)
    page.goto(url + "/settings")
    page.get_by_role("switch", name="Orbi in chat").click()
    # Simulate desktop IPC after web startup. No keys or voice samples leave
    # this browser context. The navigation below discards the temporary bridge.
    page.evaluate("""() => {
      Object.defineProperty(navigator, 'platform', {value:'MacIntel'});
      window.__TAURI_INTERNALS__ = {
        transformCallback: () => 1,
        invoke: async (command, args) => {
          if (command === 'list_remote_models') {
            window.checked = args;
            return ['vendor/test-chat'];
          }
          if (command === 'set_inference_source') window.saved = args;
          if (command === 'local_voices')
            return [{id:'test.voice',name:'Test',language:'en-US'}];
          if (command === 'speak_local') window.preview = args.voice;
        }
      };
    }""")
    page.locator('select:has(option[value="custom"])').select_option("custom")
    provider = page.get_by_label("Server type", exact=True)
    provider.select_option("openrouter")
    key = page.get_by_label("API key", exact=True)
    key.fill("mock-only")
    page.get_by_text("Check connection and list models").click()
    expect(page.locator("#provider-models option")).to_have_attribute(
        "value", "vendor/test-chat"
    )
    assert page.evaluate("checked.host") == "https://openrouter.ai/api/v1"
    page.get_by_label("Model ID", exact=True).fill("vendor/test-chat")
    page.get_by_text("Save inference source").click()
    page.wait_for_function("window.saved?.engine === 'openai-compat'")
    assert page.evaluate("saved.model") == "vendor/test-chat"
    expect(key).to_have_value("")
    key.fill("other-mock-key")
    provider.select_option("groq")
    expect(key).to_have_value("")
    expect(page.get_by_label("Server URL")).to_have_value(
        "https://api.groq.com/openai/v1"
    )
    assert "mock-key" not in page.evaluate("JSON.stringify(localStorage)")
    page.get_by_label("Mac voice", exact=True).select_option("test.voice")
    page.get_by_text("Preview voice", exact=True).click()
    page.wait_for_function("window.preview === 'test.voice'")
    page.goto(url)
    orb = page.locator("orbi-player")
    expect(orb).to_have_count(1)
    page.wait_for_function(
        "document.querySelector('orbi-player')?.hasAttribute('data-playing')"
    )
    bell = page.get_by_role("button", name="Agent approvals, 1 pending")
    bell.click()
    page.get_by_role("button", name="View details").click()
    expect(page.locator(".orbi-approvals pre")).to_contain_text("draft.md")
    page.keyboard.press("Escape")
    expect(bell).to_be_focused()
    expect(bell).to_have_attribute("aria-expanded", "false")
    assert not any("/demo/" in request for request in requests)
    mic = page.get_by_role("button", name="Voice input")
    mic.click()
    page.get_by_text("Microphone access denied", exact=True).first.wait_for()
    mic.click()
    page.get_by_text("Listening", exact=True).first.wait_for()
    page.emulate_media(reduced_motion="reduce")
    expect(orb).to_have_count(0)
    expect(page.locator(".orbi-glints")).to_have_css("animation-name", "none")
    expect(page.get_by_role("button", name="Stop recording")).to_be_enabled()
    page.evaluate("track.onended()")
    expect(mic).to_be_enabled()
    assert page.evaluate("stops") == 1
    page.emulate_media(reduced_motion="no-preference")
    expect(orb).to_have_count(1)
    page.evaluate("window.firstPlayer = document.querySelector('orbi-player')")
    page.get_by_role("button", name="Focus message input").click()
    page.keyboard.type("Test")
    page.keyboard.press("Enter")
    expect(orb).to_have_attribute("state", "thinking")
    assert page.evaluate("firstPlayer === document.querySelector('orbi-player')")
    assert page.evaluate("calls") == 1
    page.evaluate(r"""push('event: tool_call_start\n')""")
    page.evaluate(
        r"""push('data: {"tool":"web_search","arguments":{"query":"eclipses"}}\n\n')"""
    )
    expect(orb).to_have_attribute("state", "searching")
    page.evaluate(r"""push('event: tool_call_end\n'
      + 'data: {"tool":"web_search","success":true,"latency":0.251,'
      + '"result":"A summary"}\n\n'
      + 'data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n')""")
    expect(orb).to_have_attribute("state", "composing")
    tool = page.locator(".orbi-call summary")
    expect(tool).to_contain_text("251ms")
    tool.click()
    expect(page.locator(".orbi-payload pre").first).to_contain_text("eclipses")
    page.evaluate("""Object.defineProperty(navigator, 'clipboard',
        {value:{writeText:async text=>{window.copied=text}}})""")
    page.get_by_role("button", name="Copy result").click()
    page.wait_for_function("window.copied === 'A summary'")
    page.get_by_title("Stop generating", exact=True).click()
    expect(orb).to_have_attribute("state", "idle")
    page.get_by_role("button", name="Deep Research").click()
    page.locator("#chat-composer").fill("Research")
    page.locator("#chat-composer").press("Enter")
    page.wait_for_function("calls===2")
    page.evaluate(
        r"""push('data: {"type":"search_call","arguments":{"query":"eclipse"}}\n\n')"""
    )
    trace = page.locator(".orbi-trace > button")
    expect(trace).to_contain_text("0 complete")
    page.evaluate(r"""push('data: {"type":"search_result","num_hits":3}\n\n')""")
    expect(trace).to_contain_text("3 results")
    page.evaluate(r"""push('data: {"type":"synthesis","text":"Answer"}\n\n'
      + 'data: {"type":"done"}\n\n'); end()""")
    expect(orb).to_have_attribute("state", "success")
    expect(trace).to_have_attribute("aria-expanded", "false")
    expect(orb).to_have_attribute("state", "idle")
    page.reload()
    expect(orb).to_have_attribute("state", "idle")
    assert page.evaluate("calls") == 0
    page.route(url + "/health", lambda r: r.abort())
    page.route(url + "/v1/connectors", lambda r: r.abort())
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    page.get_by_text("Offline", exact=True).first.wait_for()
    expect(orb).to_have_count(0)
    page.unroute(url + "/health")
    page.route(url + "/health", lambda r: r.fulfill(json={"status": "ok"}))
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(orb).to_have_attribute("state", "idle")
    # Verify failed media leaves a working keyboard target and text status.
    page.route("**/orbi/v1/media/*.mp4", lambda r: r.abort())
    page.route("**/orbi/v1/media/*.webp", lambda r: r.abort())
    page.reload()
    focus = page.get_by_role("button", name="Focus message input")
    focus.wait_for()
    expect(focus.locator("span > svg")).to_have_count(1)
    page.get_by_text("Idle", exact=True).first.wait_for()
    expect(orb).to_have_count(0)
    focus.click()
    expect(page.locator("#chat-composer")).to_be_focused()
    # Leaving chat while recording must close the original stream.
    mic.click()
    page.get_by_text("Microphone access denied", exact=True).first.wait_for()
    mic.click()
    page.get_by_text("Listening", exact=True).first.wait_for()
    page.get_by_text("Settings", exact=True).first.click()
    page.wait_for_function("stops === 1")
    page.set_viewport_size({"width": 360, "height": 720})
    page.goto(url)
    expect(page.locator(".orbi-system")).to_have_count(0)
    expect(page.locator("aside")).to_have_attribute("data-open", "false")
    expect(page.locator(".orbi-mode-group")).to_be_visible()
    assert page.evaluate("""() => {
        const rect = s => document.querySelector(s).getBoundingClientRect()
        return rect('.orbi-mode-group').right < rect('.orbi-entry > :last-child').left
            && rect('.orbi-dock').right <= innerWidth
    }""")
    page.close()


def check_overlay(browser: Browser) -> None:
    page = browser.new_page()
    page.set_default_timeout(5000)
    page.evaluate("""() => {
      window.facts = [];
      window.hiddenCount = 0;
      window.webkit = {messageHandlers:{
        orbi:{postMessage: s => facts.push(JSON.parse(s))},
        overlay:{postMessage: s => { if(s==='hide') hiddenCount++ }}
      }};
      window.fetch = async (url, options) => url.endsWith('/models')
        ? Response.json({data:[{id:'test-model'}]})
        : new Response(new ReadableStream({
            start(c){
              window.chunk = s => c.enqueue(new TextEncoder().encode(s));
              options.signal.addEventListener('abort',()=>c.error(options.signal.reason));
            }
          }));
    }""")
    page.set_content((FRONTEND / "src-tauri/src/overlay.html").read_text())
    page.locator("#input").fill("Private message")
    page.locator("#input").press("Enter")
    page.evaluate(r"""chunk('event: tool_call_start\r\n')""")
    page.evaluate(
        r"""chunk('data: {"tool":"web_search","arguments":"private"}\r\n\r\n')"""
    )
    page.evaluate(r"""chunk('event: tool_call_end\ndata: {"tool":"web_search"}\n\n'
      + 'data: {"choices":[{"delta":{"content":"private reply"}}]}\n\n')""")
    page.keyboard.press("Escape")
    page.wait_for_function("facts.at(-1)?.phase==='Idle'")
    assert page.evaluate("hiddenCount") == 0
    page.keyboard.press("Escape")
    assert page.evaluate("hiddenCount") == 1
    facts = page.evaluate("facts")
    assert [f["phase"] for f in facts] == [
        "Thinking",
        "Searching",
        "Thinking",
        "Writing",
        "Idle",
    ]
    assert all(set(f) == {"phase", "instance", "version", "seq", "turn"} for f in facts)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=5173)
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            check_overlay(browser)
            check_chat(browser, f"http://127.0.0.1:{args.port}")
        finally:
            browser.close()
    print("Orbi chat, quick chat, remote provider and Mac voice checks passed")
