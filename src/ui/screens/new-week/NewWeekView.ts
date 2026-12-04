import { actionButton,artPanel,createPopupFrame,element } from '../../components/PopupFrame/PopupFrame';
import '../../components/PopupFrame/PopupFrame.css';
import type {NewWeekAction,NewWeekViewModel} from './NewWeekViewModel';
import './NewWeekView.css';
export interface NewWeekView {setModel(model:Readonly<NewWeekViewModel>):void;destroy():void}
export function mountNewWeekView(host:HTMLElement,model:Readonly<NewWeekViewModel>,onAction:(action:NewWeekAction)=>void):NewWeekView{
  let current=model;
  const render=()=>{
    const frame=createPopupFrame({title:current.title,modifier:'week'});
    const art=artPanel(current.illustrationSrc,'A magical spider web spanning the tower walls','week');
    art.append(element('span','dt-art__corner dt-art__corner--left','◆'),element('span','dt-art__corner dt-art__corner--right','◆'));
    frame.body.append(element('p','dt-eyebrow',current.weekLabel),art);
    const title=element('h2','dt-feature-title',current.weekName);frame.body.append(title);
    const text=element('p','dt-week-message',current.message);frame.body.append(text);
    if(current.rewardMessage)frame.body.append(element('p','dt-week-reward',current.rewardMessage));
    if(current.recoveryMessage)frame.body.append(element('p','dt-week-recovery',current.recoveryMessage));
    if(current.sectors?.length){
      const wheel=element('section','dt-week-wheel');
      wheel.append(element('strong','dt-week-wheel__heading',"This week's Wheel of Fortune"));
      const list=element('ul','dt-week-wheel__list');
      for(const sector of current.sectors){
        const row=element('li','dt-week-wheel__row');
        row.append(element('span','dt-week-wheel__icon',sector.icon),element('span','dt-week-wheel__label',sector.label),
          element('span','dt-week-wheel__desc',sector.description),element('strong','dt-week-wheel__chance',sector.chanceLabel));
        list.append(row);
      }
      wheel.append(list);frame.body.append(wheel);
    }
    if(current.paydayTitle&&current.paydayMessage){
      const pay=element('section','dt-payday-notice');
      pay.append(element('span','dt-payday-notice__icon','🪙'));
      const paycopy=element('div');paycopy.append(element('strong','dt-payday-notice__heading',current.paydayTitle),element('span','dt-payday-notice__text',current.paydayMessage));
      pay.append(paycopy);frame.body.append(pay);
    }
    const next=actionButton(current.continueLabel,'gold',()=>onAction({type:'continueRequested'}),false,'▶');
    const payroll=actionButton('Open Payroll','outline',()=>onAction({type:'openPayrollRequested'}),!current.canOpenPayroll,'▤');
    if(current.payrollDisabledReason)payroll.title=current.payrollDisabledReason;
    frame.footer.append(next,payroll);host.replaceChildren(frame.root);
  };
  render();return {setModel(m){current=m;render();},destroy(){host.replaceChildren();}};
}
