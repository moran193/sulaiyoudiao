import React, { useRef, useState } from 'react'
import { useStore, exportJSON } from '../store.js'
import { Card, SectionTitle, Badge, EmptyState, Field, Textarea } from '../components.jsx'

export function SettingsView({ onReset, onImport }) {
  const { state, updateLeaders, updatePlanners, updateExecutors, sync, syncNow } = useStore()
  const fileRef = useRef(null)
  const [msg, setMsg] = useState('')
  const [leaderText, setLeaderText] = useState((state.leaders || []).join('\n'))
  const [plannerText, setPlannerText] = useState((state.planners || []).join('\n'))
  const [executorText, setExecutorText] = useState((state.executors || []).join('\n'))
  const parseNames = (text) => text.split(/[\n,，]/).map((s) => s.trim()).filter(Boolean)

  const handleFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result)
        if (!Array.isArray(parsed.projects) || !Array.isArray(parsed.members)) throw new Error('格式不正确')
        onImport(parsed)
        const ot = parsed.overtime || {}
        const otCount = (Array.isArray(ot.records) ? ot.records.length : 0) + (Array.isArray(ot.comp) ? ot.comp.length : 0)
        setMsg(`已导入 ${parsed.projects.length} 个项目、${parsed.members.length} 位成员、${Array.isArray(parsed.todos) ? parsed.todos.length : 0} 条待办、${otCount} 条加班/调休记录`)
      } catch (err) {
        setMsg(`导入失败：${err.message}`)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>数据管理</h1>
          <p>数据仅保存在本机浏览器 · 不连接云端 · 支持备份与恢复</p>
        </div>
      </div>

      {msg && <div className="banner banner-info">{msg}</div>}

      <Card title="本机存储" subtitle="公开版不连接云端，数据仅保存在当前浏览器">
        <div className="cloud-sync">
          <div className="cloud-sync-row">
            <span className="sync-chip sync-offline">💾 本机保存</span>
            <span className="muted">{sync.message || '所有数据仅保存在当前浏览器，不会上传，也不会与其他设备共享'}</span>
          </div>
          <div className="cloud-steps">
            <div><b>使用方式</b><span>打开本链接即为空白工作台。可在「项目管理」新建项目，或用右上角「导入数据」载入本工作台导出的 JSON 备份。</span></div>
            <div><b>数据边界</b><span>数据保存在当前浏览器的本地存储中，更换浏览器、设备或清除浏览器数据后不会自动恢复，请定期用「导出 JSON 备份」留存。</span></div>
            <div><b>隐私说明</b><span>本公开版不连接任何云端数据库，也不会把数据发送给其他设备或账号；每台设备看到的内容互不影响。</span></div>
          </div>
        </div>
      </Card>

      <div className="two-col">
        <Card title="数据备份与恢复">
          <div className="setting-block">
            <h4>导出完整备份</h4>
            <p className="muted">导出包含成员档案、全部项目数据、全部待办事项与全部加班/调休记录的 JSON 文件，可用于迁移或归档。</p>
            <button className="btn btn-primary" onClick={() => exportJSON(state, `素来有调数据备份_${new Date().toISOString().slice(0, 10)}.json`)}>导出 JSON 备份</button>
          </div>
          <div className="setting-block">
            <h4>导入备份</h4>
            <p className="muted">导入将覆盖本机当前全部数据，请先备份。导入文件需为本工作台导出的 JSON 格式。</p>
            <input ref={fileRef} type="file" accept="application/json" onChange={handleFile} style={{ display: 'none' }} />
            <button className="btn btn-outline" onClick={() => fileRef.current?.click()}>选择 JSON 文件导入</button>
          </div>
          <div className="setting-block danger-zone">
            <h4>重置数据</h4>
            <p className="muted">清空本机的所有项目、全部待办事项、全部加班与调休记录，成员档案与各类名录恢复为空白状态。此操作不可撤销，请先导出备份。</p>
            <button className="btn btn-danger" onClick={onReset}>重置全部数据</button>
          </div>
          <div className="setting-block">
            <h4>项目负责人名录（独立工种）</h4>
            <p className="muted">每行一位姓名，仅用于人名记录，不纳入成员档案与任何统计。</p>
            <Field label="姓名列表" wide>
              <Textarea value={leaderText} onChange={(e) => setLeaderText(e.target.value)} placeholder={'每行一位姓名'} />
            </Field>
            <button className="btn btn-outline mt-sm" onClick={() => {
              const names = parseNames(leaderText)
              updateLeaders(names); setLeaderText(names.join('\n')); setMsg(`负责人名录已保存（${names.length} 人）`)
            }}>保存名录</button>
          </div>
          <div className="setting-block">
            <h4>策划人员名录（独立工种）</h4>
            <p className="muted">每行一位姓名，仅用于人名记录，不纳入成员档案、工作负荷或任何统计。</p>
            <Field label="姓名列表" wide>
              <Textarea value={plannerText} onChange={(e) => setPlannerText(e.target.value)} placeholder={'每行一位姓名'} />
            </Field>
            <button className="btn btn-outline mt-sm" onClick={() => {
              const names = parseNames(plannerText)
              updatePlanners(names); setPlannerText(names.join('\n')); setMsg(`策划人员名录已保存（${names.length} 人）`)
            }}>保存名录</button>
          </div>
          <div className="setting-block">
            <h4>执行人员名录（独立工种）</h4>
            <p className="muted">每行一位姓名，仅用于人名记录，不纳入成员档案与任何统计。</p>
            <Field label="姓名列表" wide>
              <Textarea value={executorText} onChange={(e) => setExecutorText(e.target.value)} placeholder={'每行一位姓名'} />
            </Field>
            <button className="btn btn-outline mt-sm" onClick={() => {
              const names = parseNames(executorText)
              updateExecutors(names); setExecutorText(names.join('\n')); setMsg(`执行人员名录已保存（${names.length} 人）`)
            }}>保存名录</button>
          </div>
        </Card>

        <Card title="数据与统计规则说明">
          <div className="rules-list">
            <div><b>存储方式</b><span>公开版数据仅保存在当前浏览器的本地存储中，不连接云端、不跨设备同步。清除浏览器数据会丢失本机数据，请定期导出备份。</span></div>
            <div><b>成员档案</b><span>初始为空，可通过导入备份或编辑档案录入成员。<b>仅设计师与项目数据关联并计入统计</b>。项目存的是设计师成员 ID，修改姓名后所有关联项目自动同步显示。</span></div>
            <div><b>负责人 / 策划 / 执行</b><span>三类均为独立工种，只记录姓名，不纳入 6 位成员档案、工作负荷、人员统计或预警。在「数据管理」中维护各自名录，项目表单中按姓名填写或选择。三类名录初始为空，可在上方各自维护。</span></div>
            <div><b>项目编号</b><span>唯一编号，新增时自动生成，不允许重复。</span></div>
            <div><b>项目类型</b><span>分为「直接成交项目」「比稿项目」「未成交项目」三类，录入项目时选择。成交状态（待确认 / 已成交 / 未成交）仍独立记录，成交金额按成交状态统计；选择「未成交项目」时请同步把成交状态设为「未成交」。比稿中标后类型仍为比稿，成交状态改为已成交并计入成交金额。</span></div>
            <div><b>月度项目数</b><span>开始日期 ≤ 当月最后一天且结束日期 ≥ 当月第一天，按唯一项目编号只计一次。</span></div>
            <div><b>成交金额</b><span>仅已成交项目按实际成交日期归属月份，未成交项目不计入；回款金额单独统计。</span></div>
            <div><b>比稿中标率</b><span>已中标 ÷（已中标 + 未中标 + 已放弃），进行中的比稿不计入分母。</span></div>
            <div><b>工作负荷</b><span>Σ（优先级权重 × 人均工时/40 ×（1+任务数/20）× 角色权重），4 个标准单位视为满负荷 100%。</span></div>
            <div><b>加班时长</b><span>记录团队成员加班。加班记录按「结束时间 − 开始时间」自动算小时数（跨夜自动 +24 小时），并按每日 8 小时折算天数；调休按小时数登记，剩余可结算加班 = 总加班小时 − 已调休小时。</span></div>
          </div>
        </Card>
      </div>

      <Card title="平台能力边界">
        <div className="capability-grid">
          <div><Badge color="green">已实现</Badge><span>项目/成员 CRUD、筛选排序、月度统计、比稿转化、负荷分析、预警、日历、甘特图、加班时长与调休、CSV/JSON 导出、自动联动</span></div>
          <div><Badge color="amber">有限制</Badge><span>公开版数据仅保存在本机，不跨设备共享；无账号体系与权限管理</span></div>
          <div><Badge color="gray">未实现</Badge><span>邮件/消息推送提醒（仅在页面内展示提醒）、附件上传、审批流、自动任务拆分</span></div>
        </div>
      </Card>
    </div>
  )
}
