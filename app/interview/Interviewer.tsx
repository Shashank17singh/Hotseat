type Mode = "speaking" | "listening" | "thinking" | "ready";

// A local illustration. Only the interview state drives its expressions.
export function Interviewer({ mode }: { mode: Mode }) {
  return (
    <svg className="interviewer" data-mode={mode} viewBox="0 0 240 240" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2=".9" y2="1">
          <stop stopColor="#afddff" /><stop offset="1" stopColor="#5086e4" />
        </linearGradient>
        <linearGradient id="skin" x1=".2" y1=".3" x2=".9" y2=".8">
          <stop stopColor="#f3ae7f" /><stop offset=".64" stopColor="#e49567" /><stop offset="1" stopColor="#c66f50" />
        </linearGradient>
        <linearGradient id="jacket" x1=".2" y1="0" x2=".9" y2="1">
          <stop stopColor="#314a6b" /><stop offset="1" stopColor="#14223f" />
        </linearGradient>
        <clipPath id="portrait"><circle cx="120" cy="120" r="110" /></clipPath>
        <g id="eye">
          <path fill="#fef2dd" d="M-11 0Q-1-8 10 0Q0 9-11 0Z" />
          <circle cy=".3" r="4.8" fill="#39202a" />
          <circle cx="-1.3" cy="-1.4" r="1.4" fill="white" />
          <path d="M-13-2Q-9 1-7-2Q1-7 10 0" fill="none" stroke="#321e24" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      </defs>
      <circle className="interviewer__ring" cx="120" cy="120" r="116" strokeWidth="2" fill="none" />
      <g clipPath="url(#portrait)">
        <rect width="240" height="240" fill="url(#sky)" />
        <path fill="#e2f4ff" opacity=".22" d="M0 0H100L46 174H0ZM113 0H134L82 168H60Z" />
        <path fill="#253353" d="M43 212Q49 142 52 139Q57 129 67 129H173Q186 130 188 144L197 220Z" />
        <path fill="#181728" d="M124 23C54 13 65 93 53 130Q42 152 52 186L187 193Q202 171 186 125C171 91 201 23 124 23Z" />
        <path fill="url(#jacket)" d="M19 251L34 204Q39 186 70 177L103 163H139L177 179Q206 188 211 207L225 257Z" />
        <path fill="#e8effc" d="M90 176L106 167H134L155 175L138 240H107Z" />
        <path fill="#be694b" d="M104 138V162L96 172Q120 199 145 172L136 161V135Z" />
        <path fill="#8c423d" d="M104 142V161Q120 174 136 157V137Z" />
        <path fill="#fffbf3" d="M102 162L120 184L101 199L87 174ZM138 162L120 184L139 199L153 174Z" />
        <path fill="#496486" d="M96 162L65 183L81 188L70 197L111 240ZM144 162L175 183L159 188L170 197L129 240Z" />
        <path fill="none" stroke="#cedef2" strokeWidth="1.4" d="M120 187V236" />
        <circle cx="125" cy="203" r="2.1" fill="#9cadbf" />
        <g className="interviewer__head">
          <path fill="#211d30" d="M68 108C44 47 82 7 129 24C170 21 193 52 172 114Z" />
          <path fill="#dc855f" d="M80 98Q61 86 67 110Q70 126 82 122M160 98Q179 86 173 110Q170 126 158 122" />
          <path fill="url(#skin)" d="M77 89Q76 50 119 45Q164 44 163 91L160 116Q158 136 143 146L131 154Q122 160 110 155Q83 142 80 120Z" />
          <path fill="#231e30" d="M73 109Q75 91 83 81Q118 76 137 50Q144 74 158 78L166 106Q190 12 116 27Q49 18 73 109Z" />
          <path fill="#3c3042" d="M65 81C61 55 82 14 127 31C104 32 82 39 65 81ZM76 78Q96 73 128 48Q105 74 76 78ZM143 36Q162 41 172 74Q160 53 143 36Z" />
          <g className="interviewer__brows" fill="none" stroke="#412430" strokeWidth="3.2" strokeLinecap="round">
            <path d="M86 91Q95 85 110 91M130 91Q143 85 154 91" />
          </g>
          <g className="interviewer__eyes">
            <use href="#eye" transform="translate(99 103)" />
            <use href="#eye" transform="translate(141 103) scale(-1 1)" />
          </g>
          <path fill="none" stroke="#b45a42" strokeWidth="1.7" strokeLinecap="round" d="M119 106L115.5 118Q118 121 123 119" />
          <path fill="#ae5040" opacity=".27" d="M132 116Q150 109 153 117Q146 123 132 116M108 116Q90 109 87 117Q94 123 108 116" />
          <g stroke="#352535" strokeWidth="2.5" fill="#d3ecff" fillOpacity=".07">
            <path d="M79 96Q95 92 114 96Q118 118 98 118Q80 119 79 96ZM161 96Q145 92 126 96Q122 118 142 118Q160 119 161 96Z" />
            <path d="M114 100Q120 97 126 100M79 97L73 96M161 97L167 96" fill="none" />
          </g>
          <path fill="#9e3d47" d="M106 130Q112 130 117 128L120 129L123 128Q129 130 134 130Q121 146 106 130Z" />
          <path className="interviewer__mouth" fill="#632339" d="M107 130Q120 133 133 130Q120 140 107 130Z" />
          <path fill="#fff9e9" d="M108 130Q120 133 132 130Q120 137 108 130Z" />
          <g fill="none" stroke="#ffdb8e" strokeWidth="2.7">
            <ellipse cx="73" cy="125" rx="4" ry="7" /><ellipse cx="167" cy="125" rx="4" ry="7" />
          </g>
        </g>
      </g>
    </svg>
  );
}
