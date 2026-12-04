"use client";

import { BanknoteIcon, BellRingIcon, GaugeIcon, ListOrderedIcon, ScaleIcon, TimerIcon, TrendingUpIcon, UserMinusIcon, UsersRoundIcon } from "lucide-react";
import { DocBlock } from "@/components/docs/doc-item";
import { DEFAULT_GRADE_RATIOS, DEMOTION_NOTE, GRADE_CRITERIA, PROMOTION_RULES } from "@/lib/interpreters/grades";
import { RELIABILITY } from "@/lib/interpreters/reliability";
import { RECRUIT_WINDOWS } from "@/lib/recruit/logic";

/** 운영자 매뉴얼 · 배정 방식: 모집 후 점수로 확정, 예비, 병원 취소 보전 (가정) */
export function AssignmentDoc() {
  return (
    <>
      <p className="text-xs text-muted-foreground">
        선착순으로 배정하면 빨리 누르는 소수에게 일이 몰려요. 그래서 조건이 맞는 통역사 모두에게 알리되 짧게 지원을 받고, 마감할 때 점수로 확정해요.
      </p>
      <DocBlock icon={ListOrderedIcon} title="흐름" tone="rule">
        <ol className="list-decimal space-y-1 pl-5 text-[13px]">
          <li>요청 상세에서 &quot;모집 시작&quot;을 누르면 언어·일정이 맞는 통역사에게 알림이 가요.</li>
          <li>모집 시간이 끝나면 점수 1위가 확정되고 2·3위는 예비 순서로 남아요. 점수가 같으면 먼저 지원한 분이 앞서요.</li>
          <li>급하면 &quot;지금 마감하고 1위 확정&quot;으로 일찍 마감할 수 있어요.</li>
          <li>1위가 아닌 지원자를 확정해야 하면 &quot;이 사람으로 확정 (예외)&quot;를 눌러요. 점수 1위가 아니라서 확인 창이 한 번 더 떠요.</li>
        </ol>
      </DocBlock>
      <DocBlock icon={TimerIcon} title="모집 시간">
        <ul className="space-y-1 text-[13px]">
          {RECRUIT_WINDOWS.map((w) => (
            <li key={w.label}>
              시작까지 {w.label}
              {w.minutes > 0 ? ` · ${w.minutes}분` : ""}
            </li>
          ))}
        </ul>
      </DocBlock>
      <DocBlock icon={UsersRoundIcon} title="지원자가 없을 때">
        <p className="text-[13px] leading-relaxed">
          카드에 &quot;지원자 없이 마감&quot;이 떠요. 조건(거리·숙련도)을 넓혀 다시 모집하거나, 전화로 가능한 통역사를 찾아 직접 확정해 주세요. 미배정 알림(시작 72·24·6시간 전)도 그대로 와요.
        </p>
      </DocBlock>
      <DocBlock icon={BanknoteIcon} title="병원 취소·환자 노쇼 보전">
        <ul className="space-y-1 text-[13px]">
          <li>원칙: 요청한 병원이 비용을 책임지고, 시작이 가까울수록 많이 보전해요. 일찍 알릴수록 병원 부담이 줄어요.</li>
          <li>환자 노쇼: 기본 100% (시작 1시간 전부터 처리)</li>
          <li>병원 취소: 기본 시작일 당일 100% · 전날 50% · 그보다 전 0%</li>
          <li>비율은 설정 화면에서 바꿀 수 있어요. 기본값은 가정이에요.</li>
          <li>확정된 통역사가 없으면 보전할 사람이 없어 0%예요. 처리하면 확정된 통역사에게 보전 비율과 함께 알림이 가요.</li>
        </ul>
      </DocBlock>
    </>
  );
}

/** 운영자 매뉴얼 · 통역사 등급과 숙련도 기준 (가정) */
export function GradeCriteriaDoc() {
  return (
    <>
      <p className="text-xs text-muted-foreground">
        통역은 외국어와 한국어를 모두 해야 해서 두 언어 실력, 의료통역 교육, 현장 경험을 함께 봐요. 등급은 언어마다 따로 매겨요 (예: 영어 S · 일본어 B). 자격증 이름과 점수 기준은 예시예요.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="bg-surface text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">등급</th>
              <th className="px-3 py-2 font-semibold">언어 실력</th>
              <th className="px-3 py-2 font-semibold">자격·교육</th>
              <th className="px-3 py-2 font-semibold">현장 경험</th>
              <th className="px-3 py-2 font-semibold">맡을 수 있는 일</th>
            </tr>
          </thead>
          <tbody className="divide-y align-top">
            {GRADE_CRITERIA.map((g) => (
              <tr key={g.grade}>
                <td className="px-3 py-2 font-semibold">{g.grade}</td>
                <td className="px-3 py-2">{g.language.ko}</td>
                <td className="px-3 py-2">{g.training.ko}</td>
                <td className="px-3 py-2">{g.experience.ko}</td>
                <td className="px-3 py-2">{g.scope.ko}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <DocBlock icon={GaugeIcon} title="숙련도 점수" tone="rule">
        <p className="text-[13px] leading-relaxed">
          숙련도 점수 = 숙련도 가중치 × 등급 비율. 기본 비율은{" "}
          {GRADE_CRITERIA.map((g) => `${g.grade} ${DEFAULT_GRADE_RATIOS[g.grade]}%`).join(" · ")}이고 설정에서 바꿀 수 있어요. 수술 요청은 S·A만 지원할 수 있어요.
        </p>
      </DocBlock>

      <DocBlock icon={TrendingUpIcon} title="승급·강등">
        <ul className="space-y-1.5 text-[13px]">
          {PROMOTION_RULES.map((p) => (
            <li key={p.from}>
              <span className="font-semibold">
                {p.from} → {p.to}
              </span>
              : 누적 {p.sessions}건 이상 · 신뢰도 {p.reliability}점 이상{p.rating !== null ? ` · 평점 ${p.rating} 이상` : ""} · {p.other.ko}
            </li>
          ))}
          <li className="text-muted-foreground">{DEMOTION_NOTE.ko}</li>
        </ul>
      </DocBlock>
    </>
  );
}

/** 운영자 매뉴얼 · 신뢰도, 확정 후 취소, 전날 일정 확인 (가정) */
export function ReliabilityDoc() {
  const r = RELIABILITY;
  return (
    <>
      <p className="text-xs text-muted-foreground">
        프리랜서라 펑크에 벌금을 물릴 수 없어요. 대신 기록을 신뢰도 점수로 남겨 모집 마감 때 확정 순서와 예비 순서에 반영해요.
      </p>
      <DocBlock icon={ScaleIcon} title="신뢰도 계산" tone="rule">
        <ul className="space-y-1 text-[13px]">
          <li>100점에서 시작해 최근 {r.windowDays}일 기록으로 빼요.</li>
          <li>
            펑크(당일 불참) −{r.noShow} · 확정 후 취소: 시작 {r.lateCancelHours}시간 이내 −{r.lateCancel}, 그 전 −{r.earlyCancel} · 늦은 체크인 −{r.lateCheckin}
          </li>
          <li>
            제시간에 마친 통역 {r.recoverEvery}건마다 +{r.recoverPoints} 회복 (100점을 넘지 않아요)
          </li>
          <li>매칭 점수에는 {r.floorForScore}점 이하 0 ~ 100점 만점으로 들어가요 (기본 가중치 15점). 모집 전 거절은 감점하지 않아요.</li>
        </ul>
      </DocBlock>
      <DocBlock icon={UserMinusIcon} title="확정 후 취소">
        <p className="text-[13px] leading-relaxed">
          통역사가 앱에서 사유를 골라 취소하면 예비 1순위가 바로 확정되고 운영자에게 알림이 와요. 예비가 없으면 미배정으로 돌아가니 다시 모집해 주세요. 운영자가 처리하는 &quot;통역사 펑크&quot;도 같은 방식으로 예비가 이어받아요.
        </p>
      </DocBlock>
      <DocBlock icon={BellRingIcon} title="전날 일정 확인">
        <p className="text-[13px] leading-relaxed">
          시작 전날 18시에 확정된 통역사에게 확인 요청이 가요. 21시까지 확인이 없으면 운영자에게 알림이 오니 예비 1순위에게 미리 연락해 두세요. 전날 18시 이후에 확정된 배정은 확정 자체를 확인으로 봐요.
        </p>
      </DocBlock>
    </>
  );
}
