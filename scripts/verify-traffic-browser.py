"""使用生产构建页面和隔离 API 样本验证流量界面，不修改真实用户数据。"""
import copy
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("TRAFFIC_TEST_URL", "http://127.0.0.1:8082")
OUTPUT = Path(os.environ.get("TEMP", ".")) / "opencode" / "traffic-browser"
OUTPUT.mkdir(parents=True, exist_ok=True)
SUMMARY = {
    "quota_bytes": 10000,
    "total_used_bytes": 1300, "remaining_bytes": 8700, "available": True,
    "unlimited": False, "accuracy": "standard", "status": "success", "updated_at": "2026-12-05T17:50:00Z",
}
RECORDS = [
    {"date": "2026-12-05", "u": 300, "d": 1000, "total_bytes": 1300},
]


def run_case(browser, width):
    context = browser.new_context(viewport={"width": width, "height": 1000}, locale="zh-CN")
    context.add_init_script("localStorage.setItem('token', 'fixture-browser-token'); localStorage.setItem('auth_data', 'fixture-browser-auth'); localStorage.setItem('language', 'zh-CN');")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    state = {"mode": "normal", "summary": copy.deepcopy(SUMMARY), "calls": [], "traffic_queries": []}

    def api(route):
        parsed = urlparse(route.request.url)
        path = parsed.path
        state["calls"].append(path)
        result = {}
        if path.endswith("/provider-bridge/capabilities"):
            if state["mode"] in ["capability_error", "plugin_disabled"]:
                status = 500 if state["mode"] == "capability_error" else 404
                route.fulfill(status=status, content_type="application/json", body=json.dumps({"message": "模拟能力查询失败"}))
                return
            result = {"enabled": True, "features": {"nodes": True, "traffic": True}}
        elif path.endswith("/user/stat/getTrafficLog"):
            result = []
        elif path.endswith("/provider-bridge/traffic/summary"):
            if state["mode"] == "summary_error":
                route.fulfill(status=500, content_type="application/json", body=json.dumps({"message": "模拟摘要失败"}))
                return
            result = state["summary"]
        elif path.endswith("/provider-bridge/traffic"):
            if state["mode"] == "error":
                route.fulfill(status=500, content_type="application/json", body=json.dumps({"message": "模拟查询失败"}))
                return
            query = parse_qs(parsed.query)
            state["traffic_queries"].append(query)
            days = int(query.get("days", [30])[0])
            records = [] if state["mode"] == "empty" else RECORDS
            result = {
                "days": days, "billing_applied": True, "summary": state["summary"],
                "records": records,
                "range": {"start_date": "2026-11-06", "end_date": "2026-12-05", "basis": "billing_date"},
                "period_total": {"u": sum(r["u"] for r in records), "d": sum(r["d"] for r in records), "total_bytes": sum(r["total_bytes"] for r in records), "record_count": len(records)},
                "trend": [
                    {"date": "2026-12-04", "total_bytes": None},
                    {"date": "2026-12-05", "total_bytes": 1300 if records else None},
                ],
            }
        elif path.endswith("/user/checkLogin"):
            result = {"is_login": True}
        elif path.endswith("/user/info"):
            result = {"email": "fixture@example.invalid", "balance": 0, "transfer_enable": 10000, "u": 200, "d": 400, "plan_id": 1}
        elif path.endswith("/user/getSubscribe"):
            result = {"plan": {"id": 1, "name": "测试套餐"}, "transfer_enable": 10000, "u": 200, "d": 400, "subscribe_url": "https://example.invalid/fixture", "expired_at": None}
        elif path.endswith("/user/getStat"):
            result = [0, 0, 0]
        elif path.endswith("/user/notice/fetch"):
            result = []
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"data": result}))

    page.route("**/api/v1/**", api)
    page.goto(BASE_URL + "/#/trafficlog")
    page.wait_for_load_state("networkidle")
    if page.locator(".traffic-chart").count() == 0:
        page.screenshot(path=str(OUTPUT / f"traffic-diagnostic-{width}.png"), full_page=True)
        print(json.dumps({"页面": page.url, "接口": state["calls"], "异常": errors, "正文": page.inner_text("body")[:1800]}, ensure_ascii=False), flush=True)
    page.locator(".traffic-chart canvas").wait_for()
    assert page.locator(".traffic-table tbody tr").count() == 1, "同账单日期应合并为一行"
    cells = page.locator(".traffic-table tbody tr").first.locator("td").all_text_contents()
    assert cells == ["2026-12-05", "300 B", "1000 B", "1.27 KB"], "汇总后按计费字节展示，不重复乘倍率"
    assert "2026-12-05" in page.locator(".traffic-table").inner_text(), "账单日期不得偏移"
    assert page.get_by_label("流量来源").count() == 0
    assert not any(word in page.inner_text("body") for word in ["Vox", "自建", "来源", "UTC", "上游"]), "用户页面不得暴露资源来源"
    assert page.locator(".traffic-chart").get_attribute("_echarts_instance_"), "首次加载应完成图表初始化"
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "页面不应整体横向溢出"
    # 图表动画结束后分别截图首屏与滚动容器中的记录，避免整页截图截断内部滚动区。
    page.wait_for_timeout(1000)
    page.screenshot(path=str(OUTPUT / f"traffic-{width}.png"))
    page.locator(".traffic-table").scroll_into_view_if_needed()
    page.screenshot(path=str(OUTPUT / f"traffic-records-{width}.png"))
    print(f"通过：{width}px 首次绘图、统一账单记录、来源信息隔离及布局")

    with page.expect_response(lambda response: urlparse(response.url).path.endswith("/provider-bridge/traffic") and parse_qs(urlparse(response.url).query) == {"days": ["90"]}):
        page.get_by_label("查询范围").select_option("90")
    page.locator(".traffic-chart canvas").wait_for()
    assert state["traffic_queries"][-1] == {"days": ["90"]}, repr(state["traffic_queries"])
    print(f"通过：{width}px 查询天数筛选与统一请求参数")

    state["mode"] = "error"
    page.get_by_role("button", name="刷新", exact=True).click()
    page.get_by_role("alert").wait_for()
    assert page.locator(".traffic-table").count() == 0, "错误时不得残留旧记录"
    state["mode"] = "normal"
    page.get_by_role("button", name="重试", exact=True).click()
    page.locator(".traffic-chart canvas").wait_for()
    state["mode"] = "empty"
    page.get_by_role("button", name="刷新", exact=True).click()
    page.get_by_text("所选期间暂无已记录流量。").first.wait_for()
    assert page.locator(".traffic-chart canvas").count() == 0
    print(f"通过：{width}px 错误、重试和空态")

    state["mode"] = "normal"
    state["summary"]["accuracy"] = "estimated"
    state["summary"]["status"] = "delayed"
    page.get_by_role("button", name="刷新", exact=True).click()
    page.locator(".status-note").wait_for()
    assert "估算" in page.locator(".status-note").inner_text()
    assert "更新延迟" in page.locator(".status-note").inner_text()
    assert not any(word in page.inner_text("body") for word in ["Vox", "自建", "来源", "UTC", "上游"])
    print(f"通过：{width}px 估算和延迟提示使用平台统一文案")

    try:
        with page.expect_response(lambda response: urlparse(response.url).path.endswith("/provider-bridge/traffic/summary")):
            page.goto(BASE_URL + "/#/dashboard")
    except Exception:
        print(json.dumps({"页面": page.url, "接口": state["calls"], "异常": errors, "正文": page.inner_text("body")[:2200]}, ensure_ascii=False), flush=True)
        raise
    page.wait_for_function("document.querySelector('.stats-value') && [...document.querySelectorAll('.stats-value')].some(el => el.innerText === '8.5 KB')")
    assert "/api/v1/provider-bridge/traffic/summary" in state["calls"], "仪表盘必须查询共享摘要"
    assert "流量统计暂不可用" not in page.inner_text("body")
    assert not any(word in page.inner_text("body") for word in ["Vox", "自建", "UTC", "上游"])
    print(f"通过：{width}px 仪表盘采用平台统一额度和通用状态")
    state["summary"].update({"available": False, "total_used_bytes": None, "remaining_bytes": None, "status": "pending"})
    with page.expect_response(lambda response: urlparse(response.url).path.endswith("/provider-bridge/traffic/summary")):
        page.reload()
    page.wait_for_function("[...document.querySelectorAll('.stats-value')].some(el => el.innerText === '待同步')")
    assert "当前账期待同步" not in page.inner_text("body"), "仪表盘剩余流量下方不应显示附加说明"
    state["mode"] = "summary_error"
    with page.expect_response(lambda response: urlparse(response.url).path.endswith("/provider-bridge/traffic/summary") and response.status == 500):
        page.reload()
    page.wait_for_function("[...document.querySelectorAll('.stats-value')].some(el => el.innerText === '暂不可用')")
    assert "流量统计暂不可用" not in page.inner_text("body"), "仪表盘只通过流量数值表达暂不可用状态"
    print(f"通过：{width}px 仪表盘待同步与摘要失败均不回退为错误余额")
    assert not errors, "页面运行异常：" + repr(errors)
    assert "/api/v1/user/stat/getTrafficLog" not in state["calls"], "本项目不应调用原生历史接口"
    state["mode"] = "capability_error"
    page.evaluate("sessionStorage.clear()")
    page.goto(BASE_URL + "/#/trafficlog")
    page.reload()
    page.get_by_role("alert").wait_for()
    assert "/api/v1/user/stat/getTrafficLog" not in state["calls"], "探测失败不得静默回退"
    state["mode"] = "normal"
    page.get_by_role("button", name="重试", exact=True).click()
    page.locator(".traffic-chart canvas").wait_for()
    state["mode"] = "capability_error"
    page.evaluate("sessionStorage.clear()")
    page.goto(BASE_URL + "/#/dashboard")
    page.reload()
    page.wait_for_function("[...document.querySelectorAll('.stats-value')].some(el => el.innerText === '暂不可用')")
    print(f"通过：{width}px 能力探测故障保留错误、重试恢复及仪表盘未知额度")
    state["mode"] = "plugin_disabled"
    page.evaluate("sessionStorage.clear()")
    page.goto(BASE_URL + "/#/trafficlog")
    page.reload()
    page.wait_for_load_state("networkidle")
    assert "/api/v1/user/stat/getTrafficLog" in state["calls"], "明确停用应回退原生历史接口"
    assert not errors, "页面运行异常：" + repr(errors)
    print(f"通过：{width}px 插件未启用时回退原生流量页面")
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, channel=os.environ.get("TRAFFIC_TEST_BROWSER", "chrome"))
    try:
        for width in [1440, 390]:
            run_case(browser, width)
    finally:
        browser.close()
print("通过：流量浏览器回归完成")
